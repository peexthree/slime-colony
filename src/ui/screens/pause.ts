// Пауза забега (#pause-modal): заголовок, сводка забега и три действия.
// Раньше пауза открывала полное главное меню (keyart, биолаб, бейджи) -
// вторичные кнопки конкурировали с продолжением. Шаблон вставляется
// injectScreens() синхронно ДО initDom(), как остальные экраны.
export function pauseScreen(): string {
  return `
    <div id="pause-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="death-card pause-card">
        <svg class="corner tl" viewBox="0 0 48 48" aria-hidden="true"><use href="#ico-corner-frame"/></svg>
        <svg class="corner tr" viewBox="0 0 48 48" aria-hidden="true"><use href="#ico-corner-frame"/></svg>
        <svg class="corner bl" viewBox="0 0 48 48" aria-hidden="true"><use href="#ico-corner-frame"/></svg>
        <svg class="corner br" viewBox="0 0 48 48" aria-hidden="true"><use href="#ico-corner-frame"/></svg>

        <div class="death-header">
          <h1 id="pause-title" data-i18n="pause_title">ПАУЗА</h1>
          <p id="pause-stats"></p>
        </div>
        <div id="pause-actions">
          <button id="pause-resume-btn" type="button"><span data-i18n="pause_resume">ПРОДОЛЖИТЬ</span></button>
          <button id="pause-settings-btn" class="ghost-btn" type="button"><svg viewBox="0 0 32 32" class="bio-violet" aria-hidden="true"><use href="#ico-gear-settings"/></svg> <span data-i18n="pause_settings">НАСТРОЙКИ</span></button>
          <button id="pause-menu-btn" class="ghost-btn" type="button"><svg viewBox="0 0 32 32" class="bio-cyan" aria-hidden="true"><use href="#ico-book-codex"/></svg> <span data-i18n="pause_to_menu">В ГЛАВНОЕ МЕНЮ</span></button>
        </div>
      </div>
    </div>
`;
}
