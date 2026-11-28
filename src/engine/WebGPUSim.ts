// WebGPU-симуляция: compute-пайплайны агентов и диффузии, ping-pong буферы, async readback
import shaderCode from '../shaders/physarum.wgsl?raw';
import { AGENT_COUNT, Beacon, BioNode, MAX_BEACONS, MAX_NODES, SIM_HEIGHT, SIM_WIDTH } from './types';
import type { PhysarumBackend, PhysarumSim, SimResolutionProvider } from './physarumSim';
import { roundEvenSim } from './simResolution';

export interface NodeStat {
  playerDensity: number;
  enemyDensity: number;
}

export class WebGPUSim implements PhysarumSim, SimResolutionProvider {
  private device!: GPUDevice;
  private context!: GPUCanvasContext;

  // Текущая сетка симуляции (тексели): база 960x540, ресайз - setResolution()
  private simW = SIM_WIDTH;
  private simH = SIM_HEIGHT;
  // Layout'ы bind groups: нужны для переподключения при адаптивном ресайзе
  private computeLayout!: GPUBindGroupLayout;
  private renderLayout!: GPUBindGroupLayout;
  private canvasFormat!: GPUTextureFormat;

  private agentsBuffer!: GPUBuffer;
  private trailA!: GPUBuffer;
  private trailB!: GPUBuffer;
  private paramsBuffer!: GPUBuffer;
  private beaconsBuffer!: GPUBuffer;
  private nodesBuffer!: GPUBuffer;
  private nodeStatsBuffer!: GPUBuffer;
  private readbackBuffer!: GPUBuffer;

  private updatePipeline!: GPUComputePipeline;
  private diffusePipeline!: GPUComputePipeline;
  private sampleNodesPipeline!: GPUComputePipeline;
  private renderPipeline!: GPURenderPipeline;

  private computeBGs!: [GPUBindGroup, GPUBindGroup];
  private renderBGs!: [GPUBindGroup, GPUBindGroup];

  private pingPong = 0;
  private frame = 0;
  private sporeCursor = 0;
  private isReadingBack = false;
  private lastReadbackTime = 0;
  private readbackEpoch = 0;
  /** Предвыделенные скретч-буферы: ноль аллокаций на горячем пути кадра */
  private paramScratch = new ArrayBuffer(128);
  private paramF32 = new Float32Array(this.paramScratch);
  private paramU32 = new Uint32Array(this.paramScratch);
  private nodeScratch = new Float32Array(MAX_NODES * 4);
  private beaconScratch = new Float32Array(MAX_BEACONS * 8);
  private sporeScratch = new Float32Array(0);
  private deviceLost = false;
  /** Бэкенд симуляции: для диагностики и общего контракта PhysarumSim */
  readonly backend: PhysarumBackend = 'webgpu';
  onDeviceLost?: (reason: string) => void;
  readonly agentCount = AGENT_COUNT;
  private activeAgentCount = AGENT_COUNT;

  /** Настройка качества симуляции: доля активных агентов (0.5..1.0) */
  setQualityRatio(ratio: number): void {
    const r = Math.max(0.35, Math.min(1, ratio));
    this.activeAgentCount = Math.max(1024, Math.floor(this.agentCount * r));
  }

  /** Фактический размер сетки (для адаптивного маппинга координат в bridge) */
  get simWidth(): number {
    return this.simW;
  }

  get simHeight(): number {
    return this.simH;
  }

  async init(canvas: HTMLCanvasElement): Promise<void> {
    if (!navigator.gpu) {
      throw new Error('WebGPU не поддерживается. Откройте игру в Chromium 113+ или включите dom.webgpu.enabled в Firefox');
    }
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('Не удалось получить GPU-адаптер');

    // Адаптивные лимиты под размер storage-буферов
    this.device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
        maxBufferSize: adapter.limits.maxBufferSize,
      },
    });
    this.device.onuncapturederror = (e) => console.error('WebGPU:', e.error.message);
    void this.device.lost.then((info) => {
      this.deviceLost = true;
      console.warn('WebGPU device lost:', info.reason, info.message);
      this.onDeviceLost?.(info.message || info.reason || 'GPU device lost');
    });

    this.context = canvas.getContext('webgpu')!;
    if (!this.context) throw new Error('Не удалось получить WebGPU-контекст канваса');
    const format = navigator.gpu.getPreferredCanvasFormat();
    this.canvasFormat = format;

    // Используем текущий this.simW/this.simH (если setResolution вызван до init, он сохраняется)
    canvas.width = this.simW;
    canvas.height = this.simH;
    this.context.configure({
      device: this.device,
      format,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });

    this.sporeScratch = new Float32Array((this.agentCount / 2) * 4);
    const trailBytes = this.simW * this.simH * 4 * 4;
    this.trailA = this.device.createBuffer({ size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.trailB = this.device.createBuffer({ size: trailBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.agentsBuffer = this.device.createBuffer({
      size: this.agentCount * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.paramsBuffer = this.device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.beaconsBuffer = this.device.createBuffer({ size: MAX_BEACONS * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.nodesBuffer = this.device.createBuffer({ size: MAX_NODES * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.nodeStatsBuffer = this.device.createBuffer({ size: MAX_NODES * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    this.readbackBuffer = this.device.createBuffer({ size: MAX_NODES * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

    const module = this.device.createShaderModule({ code: shaderCode });
    if (typeof module.getCompilationInfo === 'function') {
      const info = await module.getCompilationInfo();
      const errors = info.messages.filter((m) => m.type === 'error');
      if (errors.length > 0) {
        const detail = errors.map((m) => `L${m.lineNum}:${m.linePos} ${m.message}`).join('; ');
        throw new Error(`Ошибка компиляции WGSL-шейдера: ${detail}`);
      }
    }

    const computeLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.computeLayout = computeLayout;
    const computePipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [computeLayout] });

    this.updatePipeline = this.device.createComputePipeline({
      layout: computePipelineLayout,
      compute: { module, entryPoint: 'updateAgents' },
    });
    this.diffusePipeline = this.device.createComputePipeline({
      layout: computePipelineLayout,
      compute: { module, entryPoint: 'diffuse' },
    });
    this.sampleNodesPipeline = this.device.createComputePipeline({
      layout: computePipelineLayout,
      compute: { module, entryPoint: 'sampleNodes' },
    });

    const renderLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.renderLayout = renderLayout;

    this.renderPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [renderLayout] }),
      vertex: { module, entryPoint: 'vertMain' },
      fragment: { module, entryPoint: 'fragMain', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    });

    this.computeBGs = [this.makeComputeBG(this.trailA, this.trailB), this.makeComputeBG(this.trailB, this.trailA)];

    this.renderBGs = [this.makeRenderBG(this.trailB), this.makeRenderBG(this.trailA)];
    this.resetColonies();
  }

  /** Compute bind group: единый layout для init и адаптивного ресайза */
  private makeComputeBG(inBuf: GPUBuffer, outBuf: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.computeLayout,
      entries: [
        { binding: 0, resource: { buffer: this.paramsBuffer } },
        { binding: 1, resource: { buffer: this.agentsBuffer } },
        { binding: 2, resource: { buffer: inBuf } },
        { binding: 3, resource: { buffer: outBuf } },
        { binding: 4, resource: { buffer: this.beaconsBuffer } },
        { binding: 5, resource: { buffer: this.nodesBuffer } },
        { binding: 6, resource: { buffer: this.nodeStatsBuffer } },
      ],
    });
  }

  /** Render bind group: единый layout для init и адаптивного ресайза */
  private makeRenderBG(buf: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: this.renderLayout,
      entries: [
        { binding: 0, resource: { buffer: this.paramsBuffer } },
        { binding: 1, resource: { buffer: buf } },
      ],
    });
  }

  /**
   * Адаптивный ресайз сетки (см. simResolution.ts): ping-pong буферы следа
   * пересоздаются под новый размер, bind groups переподключаются, канвас
   * перенастраивается. Содержимое следа сбрасывается, колонии расселяются
   * заново (сохранение следа при ресайзе не требуется по контракту).
   * Вызов с текущим размером - no-op: ни одной GPU-реаллокации.
   */
  setResolution(w: number, h: number): void {
    const nw = roundEvenSim(w);
    const nh = roundEvenSim(h);
    if (nw === this.simW && nh === this.simH) return; // тот же размер: early return
    this.simW = nw;
    this.simH = nh;
    if (!this.device || this.deviceLost || !this.context) {
      // До init / после потери устройства: init привяжет ресурсы к this.simW/simH
      return;
    }
    const bytes = nw * nh * 4 * 4;
    const oldA = this.trailA;
    const oldB = this.trailB;
    this.trailA = this.device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.trailB = this.device.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    // Переподключение bind groups под новые буферы (до уничтожения старых)
    this.computeBGs = [this.makeComputeBG(this.trailA, this.trailB), this.makeComputeBG(this.trailB, this.trailA)];
    this.renderBGs = [this.makeRenderBG(this.trailB), this.makeRenderBG(this.trailA)];
    oldA.destroy();
    oldB.destroy();
    // Канвас: свапчейн отдаёт текстуру нового размера автоматически,
    // configure повторяем для совместимости со старыми реализациями WebGPU
    const canvas = this.context.canvas as HTMLCanvasElement;
    canvas.width = nw;
    canvas.height = nh;
    this.context.configure({
      device: this.device,
      format: this.canvasFormat,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    // След сброшен, колонии расселены по всей новой сетке
    this.resetColonies();
  }

  resetColonies(): void {
    this.readbackEpoch++;
    if (this.deviceLost || !this.device) return;
    // Очистка следов (размер под текущую адаптивную сетку)
    const zeros = new Float32Array(this.simW * this.simH * 4);
    this.device.queue.writeBuffer(this.trailA, 0, zeros);
    this.device.queue.writeBuffer(this.trailB, 0, zeros);
    this.pingPong = 0;
    this.sporeCursor = 0;

    // Оба штамма рассеяны по всему полю: живая сеть с первого кадра, без пустого центра
    const data = new Float32Array(this.agentCount * 4);
    const half = this.agentCount / 2;

    for (let i = 0; i < this.agentCount; i++) {
      const isEnemy = i >= half;
      const base = i * 4;
      data[base] = Math.random() * this.simW;
      data[base + 1] = Math.random() * this.simH;
      data[base + 2] = Math.random() * Math.PI * 2;
      data[base + 3] = isEnemy ? 1 : 0;
    }
    this.device.queue.writeBuffer(this.agentsBuffer, 0, data);
  }

  /** Вброс свежих агентов игрока: кольцевой курсор по активной первой половине буфера.
   *  Координаты приходят в базовой системе SIM_WIDTH x SIM_HEIGHT и масштабируются
   *  в текущую адаптивную сетку (радиус облака - тем же множителем). */
  spawnPlayerSpores(x: number, y: number, count = 4000): void {
    if (this.deviceLost) return;
    const kx = this.simW / SIM_WIDTH;
    const ky = this.simH / SIM_HEIGHT;
    const km = (kx + ky) * 0.5;
    const half = Math.max(1, Math.floor(this.activeAgentCount / 2));
    const batch = Math.min(count, half);
    const data = this.sporeScratch;
    for (let i = 0; i < batch; i++) {
      const r = Math.random() * 18 * km;
      const a = Math.random() * Math.PI * 2;
      const base = i * 4;
      data[base] = x * kx + Math.cos(a) * r;
      data[base + 1] = y * ky + Math.sin(a) * r;
      data[base + 2] = a;
      data[base + 3] = 0;
    }
    const capacity = Math.max(1, half - batch);
    const startIdx = this.sporeCursor % capacity;
    this.sporeCursor = (startIdx + batch) % capacity;
    this.device.queue.writeBuffer(this.agentsBuffer, startIdx * 16, data, 0, batch * 4);
  }

  step(
    time: number,
    dt: number,
    nodes: BioNode[],
    beacons: Beacon[],
    aiTarget: { x: number; y: number },
    aiIntensity: number,
    evaporation: number,
    scaleId: number,
    camDeltaX: number,
    camDeltaY: number,
    onNodeStats: (stats: NodeStat[]) => void
  ): void {
    if (this.deviceLost) return;
    // 1. Uniform: 64 байта = 12 x f32/u32 + scaleId + pad
    // Размер сетки - фактический (адаптивный): WGSL полностью параметризован
    const f32 = this.paramF32;
    const u32 = this.paramU32;
    f32[0] = this.simW;
    f32[1] = this.simH;
    f32[2] = dt;
    f32[3] = time;
    u32[4] = this.activeAgentCount;
    u32[5] = Math.min(beacons.length, MAX_BEACONS);
    u32[6] = Math.min(nodes.length, MAX_NODES);
    u32[7] = this.frame;
    f32[8] = aiTarget.x;
    f32[9] = aiTarget.y;
    f32[10] = aiIntensity;
    f32[11] = evaporation;
    f32[12] = scaleId;
    f32[13] = camDeltaX;
    f32[14] = camDeltaY;
    f32[15] = 0;
    this.device.queue.writeBuffer(this.paramsBuffer, 0, this.paramScratch);
    this.frame++;

    // 2. Узлы и маяки (без аллокаций на горячем пути)
    const nData = this.nodeScratch;
    nData.fill(0);
    const nCount = Math.min(nodes.length, MAX_NODES);
    for (let i = 0; i < nCount; i++) {
      const n = nodes[i];
      nData[i * 4] = n.x;
      nData[i * 4 + 1] = n.y;
      nData[i * 4 + 2] = n.radius;
      nData[i * 4 + 3] = n.owner;
    }
    this.device.queue.writeBuffer(this.nodesBuffer, 0, nData);

    const bData = this.beaconScratch;
    bData.fill(0);
    const bCount = Math.min(beacons.length, MAX_BEACONS);
    for (let i = 0; i < bCount; i++) {
      const b = beacons[i];
      const o = i * 8;
      bData[o] = b.x;
      bData[o + 1] = b.y;
      bData[o + 2] = b.radius;
      bData[o + 3] = b.kind;
      bData[o + 4] = b.maxTtl > 0 ? Math.max(0, Math.min(1, b.ttl / b.maxTtl)) : 1;
    }
    this.device.queue.writeBuffer(this.beaconsBuffer, 0, bData);

    // 3. Compute + render
    const enc = this.device.createCommandEncoder();
    const bg = this.computeBGs[this.pingPong];

    const cPass = enc.beginComputePass();
    cPass.setBindGroup(0, bg);
    cPass.setPipeline(this.updatePipeline);
    cPass.dispatchWorkgroups(Math.ceil(this.activeAgentCount / 64));
    cPass.setPipeline(this.diffusePipeline);
    cPass.dispatchWorkgroups(Math.ceil(this.simW / 8), Math.ceil(this.simH / 8));

    const nodeCount = Math.min(nodes.length, MAX_NODES);
    const shouldReadback = !this.isReadingBack && performance.now() - this.lastReadbackTime > 160;
    if (shouldReadback && nodeCount > 0) {
      cPass.setPipeline(this.sampleNodesPipeline);
      cPass.dispatchWorkgroups(nodeCount);
    }
    cPass.end();

    if (shouldReadback && nodeCount > 0) {
      enc.copyBufferToBuffer(this.nodeStatsBuffer, 0, this.readbackBuffer, 0, nodeCount * 8);
    }

    const rPass = enc.beginRenderPass({
      colorAttachments: [{
        view: this.context.getCurrentTexture().createView(),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: { r: 0, g: 0, b: 0, a: 1 },
      }],
    });
    rPass.setPipeline(this.renderPipeline);
    rPass.setBindGroup(0, this.renderBGs[this.pingPong]);
    rPass.draw(3);
    rPass.end();

    this.device.queue.submit([enc.finish()]);
    this.pingPong = 1 - this.pingPong;

    // 4. Асинхронное чтение плотности штаммов на узлах (без блокировки кадра)
    if (shouldReadback && nodeCount > 0) {
      this.isReadingBack = true;
      this.lastReadbackTime = performance.now();
      const epoch = this.readbackEpoch;
      this.readbackBuffer.mapAsync(GPUMapMode.READ).then(() => {
        const raw = new Float32Array(this.readbackBuffer.getMappedRange()).slice(0, nodeCount * 2);
        this.readbackBuffer.unmap();
        this.isReadingBack = false;
        if (epoch !== this.readbackEpoch) return;
        const stats: NodeStat[] = [];
        for (let i = 0; i < nodeCount; i++) {
          stats.push({ playerDensity: raw[i * 2], enemyDensity: raw[i * 2 + 1] });
        }
        onNodeStats(stats);
      }).catch(() => {
        this.isReadingBack = false;
      });
    }
  }

  /**
   * Снимок последнего отрисованного кадра physarum-поля для Портрета организма.
   */
  async captureFrame(): Promise<HTMLCanvasElement | null> {
    try {
      const c = document.createElement('canvas');
      c.width = this.simW;
      c.height = this.simH;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(this.context.canvas as HTMLCanvasElement, 0, 0, this.simW, this.simH);
      return c;
    } catch (e) {
      console.warn('captureFrame fallback to null:', e);
      return null;
    }
  }

  /** Освобождение GPU-буферов и устройства */
  destroy(): void {
    this.readbackEpoch++;
    this.deviceLost = true;
    this.trailA?.destroy();
    this.trailB?.destroy();
    this.agentsBuffer?.destroy();
    this.paramsBuffer?.destroy();
    this.beaconsBuffer?.destroy();
    this.nodesBuffer?.destroy();
    this.nodeStatsBuffer?.destroy();
    this.readbackBuffer?.destroy();
    this.device?.destroy();
  }
}
