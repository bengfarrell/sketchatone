import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    width: 100%;
    max-width: 100%;
    overflow-x: hidden;
  }

  /* Slotted form title (back button + title) for Actions/Groups panels */
  .panel-form-title {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .panel-form-title .panel-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--sketch-color-gray-900);
    letter-spacing: 0.3px;
    text-transform: uppercase;
    opacity: 0.9;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dashboard {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
    background: var(--sketch-color-gray-50);
    max-width: 100%;
    box-sizing: border-box;
  }

  .config-editor-view {
    min-height: 100dvh;
    color: var(--sketch-color-gray-900);
  }

  .performance-theme {
    --sketch-form-column-gap: 24px;
    display: block;
    color-scheme: light;
  }

  .performance-theme[color="dark"] {
    color-scheme: dark;
  }

  .performance-view {
    --sketch-color-gray-50: var(--spectrum-background-layer-1-color);
    --sketch-color-gray-75: var(--spectrum-background-layer-2-color);
    --sketch-color-gray-100: var(--spectrum-background-layer-2-color);
    --sketch-color-gray-200: var(--spectrum-gray-300);
    --sketch-color-gray-300: var(--spectrum-gray-400);
    --sketch-color-gray-400: var(--spectrum-neutral-subdued-content-color-default);
    --sketch-color-gray-500: var(--spectrum-neutral-subdued-content-color-default);
    --sketch-color-gray-600: var(--spectrum-neutral-subdued-content-color-default);
    --sketch-color-gray-700: var(--spectrum-neutral-content-color-default);
    --sketch-color-gray-800: var(--spectrum-neutral-content-color-default);
    --sketch-color-gray-900: var(--spectrum-neutral-content-color-default);
    --sketch-color-accent-500: var(--spectrum-accent-content-color-default);
    --sketch-color-green-600: var(--spectrum-positive-color-900);
    --sketch-color-notice-bg: var(--spectrum-informative-background-color-default);
    --sketch-color-notice-fg: var(--spectrum-informative-content-color-default);
    --sketch-color-positive-fg: var(--spectrum-positive-color-900);
    --sketch-color-green-100: var(--spectrum-background-layer-2-color);
    --sketch-color-green-300: var(--spectrum-gray-400);
    --sketch-color-green-500: var(--spectrum-positive-color-900);
    --sketch-color-green-700: var(--spectrum-positive-color-900);
    --sketch-color-red-100: var(--spectrum-background-layer-2-color);
    --sketch-color-red-600: var(--spectrum-negative-color-900);
    --sketch-color-red-700: var(--spectrum-negative-color-900);
    --sketch-color-orange-100: var(--spectrum-background-layer-2-color);
    --sketch-color-blue-100: var(--spectrum-background-layer-2-color);
    --sketch-color-blue-900: var(--spectrum-neutral-content-color-default);
    --sketch-color-purple-100: var(--spectrum-background-layer-2-color);
    --sketch-color-purple-900: var(--spectrum-neutral-content-color-default);
    --sketch-font-sans: var(--spectrum-sans-font-family-stack);
    min-height: 100dvh;
    height: 100dvh;
    overflow: hidden;
    gap: 0;
    padding: 0;
    color: var(--sketch-color-gray-900);
    font-family: var(--sketch-font-sans);
    background: var(--spectrum-background-layer-1-color);
    font-size: var(--spectrum-body-size-s);
    line-height: var(--spectrum-body-line-height);
  }

  .performance-header {
    position: relative;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--spectrum-spacing-200);
    padding: var(--spectrum-spacing-100) var(--spectrum-spacing-300);
    background: var(--sketch-color-gray-100);
    border-bottom: var(--spectrum-border-width-100) solid var(--sketch-color-gray-300);
  }

  .performance-brand {
    display: flex;
    align-items: center;
    gap: var(--spectrum-spacing-300);
  }

  .performance-brand img {
    display: block;
    border-radius: var(--spectrum-corner-radius-100);
    width: 120px;
    height: 45px;
  }

  .performance-section-label {
    display: inline-flex;
    align-items: center;
    gap: var(--spectrum-spacing-75);
    white-space: nowrap;
  }

  .performance-section-label sp-icon-chevron-down {
    width: 16px;
    height: 16px;
  }

  .performance-appearance {
    display: flex;
    align-items: center;
    gap: var(--spectrum-spacing-100);
  }

  .performance-header-actions {
    display: flex;
    align-items: center;
    gap: var(--spectrum-spacing-100);
    margin-left: auto;
  }

  .performance-menu-toggle {
    display: none;
    min-width: 0;
    min-height: 48px;
  }

  /* Keep primary performance controls at least 48px for on-stage touch use. */
  .performance-view sp-action-button,
  .performance-view sp-action-menu {
    --mod-actionbutton-height: 48px;
  }

  .performance-appearance sp-action-button {
    min-height: 48px;
    min-width: 48px;
    width: 48px;
  }

  .performance-theme-error {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--spectrum-negative-content-color-default);
    font-size: var(--spectrum-body-size-s);
  }

  .performance-nav, .panels-navigation {
    display: flex;
    justify-content: center;
    gap: var(--spectrum-spacing-75);
  }

  .performance-nav a, .panels-navigation a {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    padding-inline: var(--spectrum-spacing-100);
    border-radius: var(--spectrum-corner-radius-100);
    color: var(--spectrum-neutral-subdued-content-color-default);
    text-decoration: none;
    white-space: nowrap;
  }

  .performance-nav a[aria-current="page"], .panels-navigation a[aria-current="page"] {
    color: var(--spectrum-neutral-content-color-default);
    font-weight: var(--spectrum-bold-font-weight);
  }

  .performance-nav a:not([aria-disabled="true"]):hover,
  .panels-navigation a:not([aria-disabled="true"]):hover {
    background: var(--spectrum-background-layer-2-color);
    color: var(--spectrum-neutral-content-color-default);
  }

  .performance-nav a:focus-visible, .panels-navigation a:focus-visible {
    outline: 2px solid var(--spectrum-focus-indicator-color);
    outline-offset: 2px;
  }

  .performance-nav a[aria-disabled="true"], .panels-navigation a[aria-disabled="true"] {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .panels-navigation a {
    color: var(--sketch-color-gray-900);
    padding-inline: 12px;
    border-radius: 4px;
  }

  .panels-navigation a:focus-visible {
    outline-color: var(--sketch-color-accent-500);
  }

  .performance-content {
    --performance-content-block-padding: var(--spectrum-spacing-400);
    --performance-content-inline-padding: var(--spectrum-spacing-400);
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    padding: var(--performance-content-block-padding) var(--performance-content-inline-padding);
  }

  .performance-connected-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }

  .performance-disconnected {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 0;
    overflow-y: auto;
    gap: var(--spectrum-spacing-200);
    text-align: center;
  }

  .performance-disconnected h1, .performance-disconnected p {
    margin: 0;
  }

  .performance-disconnected .connection-group {
    width: 100%;
    max-width: 520px;
    min-width: 0;
  }

  .performance-connected-content > performance-chord-view {
    flex: 1;
    min-height: 0;
  }

  .performance-connected-content[hidden],
  .performance-connected-content > performance-chord-view[hidden],
  .performance-actions[hidden], .performance-chords[hidden] {
    display: none;
  }

  .performance-strum-settings, .performance-system, .performance-actions, .performance-chords {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    min-width: 0;
    gap: var(--spectrum-spacing-200);
  }

  .performance-view-navigation {
    --view-navigation-surface: var(--spectrum-background-layer-1-color);
    display: flex;
    align-items: center;
    min-width: 0;
    flex-shrink: 0;
  }

  .view-tabs {
    width: 100%;
    min-width: 0;
    --mod-tabs-item-height: calc(48px + var(--mod-tabs-divider-size, var(--spectrum-border-width-200)));
    --mod-tabs-item-horizontal-spacing: var(--spectrum-spacing-400);
  }

  .view-tabs sp-tab {
    flex-shrink: 0;
    min-width: 48px;
    text-align: center;
  }

  @media (max-width: 800px) {
    :is(.performance-strum-settings, .performance-system, .performance-actions, .performance-chords) > .performance-view-navigation,
    .performance-system > .system-device-actions {
      --view-navigation-surface: var(--spectrum-background-layer-2-color);
      margin-top: calc(-1 * var(--performance-content-block-padding));
      margin-inline: calc(-1 * var(--performance-content-inline-padding));
      padding-inline: var(--performance-content-inline-padding);
      background: var(--view-navigation-surface);
    }
  }

  .performance-settings-content, .performance-system-content, .performance-actions-content, .performance-chords-content {
    flex: 1;
    min-height: 0;
    min-width: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }

  .performance-actions-content > div, .performance-system-content > div, .performance-chords-content > div {
    max-width: 800px;
    margin-inline: auto;
  }

  .performance-actions-content > div[hidden], .performance-system-content > div[hidden], .performance-chords-content > div[hidden] {
    display: none;
  }

  .system-device-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spectrum-spacing-200);
    flex-shrink: 0;
    min-width: 0;
  }

  .usb-rescan-status {
    flex-shrink: 0;
    font-size: var(--spectrum-font-size-100);
    overflow-wrap: anywhere;
  }

  .system-device-actions > .performance-view-navigation {
    flex: 1 1 280px;
  }

  .system-device-actions > .rescan-usb-devices {
    flex-shrink: 0;
  }

  .performance-actions-editor-toolbar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--spectrum-spacing-100);
  }

  .performance-actions-editor-toolbar .add-action {
    margin-inline-start: auto;
  }

  .performance-system .midi-notes {
    background: var(--spectrum-background-layer-2-color);
  }

  .performance-midi-input, .performance-strum-release {
    margin-top: var(--spectrum-spacing-400);
    padding-top: var(--spectrum-spacing-400);
    border-top: 1px solid var(--spectrum-gray-300);
  }

  .performance-midi-input h2, .performance-strum-release h2 {
    margin: 0 0 var(--spectrum-spacing-200);
    font-size: var(--spectrum-heading-size-s);
    font-weight: 600;
  }

  .performance-release-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spectrum-spacing-200);
    margin-bottom: var(--spectrum-spacing-200);
    padding-inline: 4px;
  }

  .performance-release-heading h2 { margin: 0; }

  .performance-system .midi-notes-label,
  .performance-system .midi-notes-value {
    color: var(--spectrum-neutral-content-color-default);
  }

  .performance-system .midi-notes-value,
  .performance-system .midi-source {
    overflow-wrap: anywhere;
  }

  .performance-system .midi-input-mode-row {
    display: flex;
    flex-direction: column;
    gap: var(--spectrum-spacing-75);
  }

  .performance-view sp-picker,
  .performance-view sp-number-field,
  .performance-view sp-textfield {
    min-height: 48px;
    width: 100%;
    min-width: 0;
    max-width: 100%;
  }

  .performance-settings-content > curve-visualizer,
  .performance-settings-content > .settings-form,
  .performance-settings-content > .performance-settings-group {
    width: 100%;
    max-width: 640px;
    margin-inline: auto;
  }

  .performance-strum-settings .settings-form {
    box-sizing: border-box;
    gap: var(--spectrum-spacing-200);
    padding-block: var(--spectrum-spacing-200);
    padding-inline: 4px;
  }

  .performance-strum-release .settings-form {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: var(--sketch-form-column-gap, 24px);
  }

  .performance-strum-settings .setting-row {
    min-width: 0;
    flex-direction: column;
    align-items: stretch;
    gap: var(--spectrum-spacing-75);
  }

  .performance-strum-settings .setting-row input.sketch-input,
  .performance-strum-settings .setting-row select.sketch-select {
    width: 100%;
    min-width: 0;
    min-height: 48px;
  }

  .performance-strum-settings .settings-fields {
    display: flex;
    flex-direction: column;
    gap: var(--spectrum-spacing-200);
    min-width: 0;
  }

  .performance-strum-settings .strum-settings-divider {
    border: 0;
    border-block-start: var(--spectrum-border-width-100) solid var(--spectrum-gray-400);
    margin: var(--spectrum-spacing-200) 0;
    flex-shrink: 0;
  }

  @media (max-width: 640px) {
    .performance-strum-settings .strumming-settings {
      gap: var(--spectrum-spacing-100);
      padding-block: var(--spectrum-spacing-50);
    }

    .performance-strum-settings .strumming-settings .settings-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--spectrum-spacing-100);
      column-gap: var(--sketch-form-column-gap, 24px);
    }

    .performance-strum-settings .strumming-settings .mode-settings {
      row-gap: var(--spectrum-spacing-50);
    }

    .performance-strum-settings .shared-settings .mode-setting {
      grid-column: 1 / -1;
    }

    .performance-strum-settings .strumming-settings .setting-row {
      gap: var(--spectrum-spacing-50);
    }
  }

  .performance-diagnostics .visualizer-wrapper {
    aspect-ratio: auto;
    width: 100%;
    max-width: 480px;
    margin: 0 auto var(--spectrum-spacing-200);
  }

  .performance-diagnostics .data-values {
    justify-content: center;
  }

  .performance-diagnostics .data-item {
    background: var(--spectrum-background-layer-2-color);
    border-radius: var(--spectrum-corner-radius-100);
    font-size: var(--spectrum-body-size-xs);
  }

  .performance-diagnostics strum-events-display {
    display: block;
    height: auto;
    min-height: 100%;
  }

  @media (max-height: 600px) {
    .performance-content {
      --performance-content-block-padding: var(--spectrum-spacing-100);
    }
  }

  @media (max-height: 600px) and (min-width: 641px) and (max-width: 1000px) {
    .performance-header {
      gap: var(--spectrum-spacing-100);
      padding: var(--spectrum-spacing-100) var(--spectrum-spacing-200);
    }

    .performance-brand img {
      width: 112px;
      height: 42px;
    }
  }

  .performance-live-strum {
    flex-shrink: 0;
    padding: 8px var(--spectrum-spacing-400);
    border-top: var(--spectrum-border-width-100) solid var(--spectrum-gray-400);
    background: var(--spectrum-background-layer-1-color);
  }

  .performance-live-strum .ps-container {
    height: 64px;
    box-sizing: border-box;
    border: var(--spectrum-border-width-100) solid var(--spectrum-gray-300);
    border-radius: var(--spectrum-corner-radius-200);
    background: var(--spectrum-background-layer-2-color);
  }

  .performance-live-strum .ps-container::before {
    left: 14px;
    right: 14px;
    top: 23px;
    background: var(--spectrum-gray-300);
    opacity: 1;
  }

  .performance-live-strum .ps-string {
    top: 10px;
    bottom: 27px;
    width: 1px;
    border-radius: 2px;
    background: var(--spectrum-neutral-subdued-content-color-default);
    opacity: 0.5;
    transition: background-color 100ms ease, width 100ms ease;
  }

  .performance-live-strum .ps-label {
    bottom: 6px;
    color: var(--spectrum-neutral-content-color-default);
    font-family: var(--spectrum-code-font-family-stack);
    font-size: var(--spectrum-body-size-xs);
    font-weight: 500;
    line-height: 1.3;
  }

  .performance-live-strum .ps-string.plucked {
    width: 2px;
    background: var(--spectrum-positive-color-900);
    opacity: 1;
  }

  .performance-live-strum .ps-label.plucked {
    color: var(--spectrum-positive-color-900);
    font-weight: 600;
  }

  .performance-live-strum .ps-indicator {
    top: 23px;
    width: 10px;
    height: 10px;
    box-sizing: border-box;
    border: 1.5px solid var(--spectrum-accent-content-color-default);
    background: var(--spectrum-background-layer-2-color);
    box-shadow: 0 0 0 3px var(--spectrum-background-layer-2-color);
    transition: width 100ms ease, height 100ms ease, background-color 100ms ease;
  }

  .performance-live-strum .ps-indicator.contact {
    width: clamp(12px, calc(12px + var(--strum-pressure) * 8px), 20px);
    height: clamp(12px, calc(12px + var(--strum-pressure) * 8px), 20px);
    background: var(--spectrum-accent-content-color-default);
  }

  .performance-live-strum .performance-strip-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 64px;
    box-sizing: border-box;
    border: var(--spectrum-border-width-100) solid var(--spectrum-gray-300);
    border-radius: var(--spectrum-corner-radius-200);
    background: var(--spectrum-background-layer-2-color);
    color: var(--spectrum-neutral-subdued-content-color-default);
    font-size: var(--spectrum-body-size-s);
    font-style: normal;
  }

  @media (prefers-reduced-motion: reduce) {
    .performance-live-strum .ps-string,
    .performance-live-strum .ps-indicator {
      transition: none;
    }
  }

  .performance-footer {
    display: flex;
    flex-shrink: 0;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--spectrum-spacing-100);
    padding: var(--spectrum-spacing-75) var(--spectrum-spacing-200);
    border-top: var(--spectrum-border-width-100) solid var(--sketch-color-gray-300);
    background: var(--sketch-color-gray-100);
    color: var(--sketch-color-gray-600);
    font-size: var(--spectrum-body-size-xs);
  }

  .performance-footer-page {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--spectrum-spacing-200);
    min-width: 0;
  }

  .performance-disconnected .connection-group sp-textfield {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .performance-disconnected .connection-group sp-button {
    flex-shrink: 0;
    min-height: 48px;
  }

  .performance-footer-page[hidden] {
    display: none;
  }

  .performance-footer-button {
    flex: 0 0 48px;
    width: 48px;
    min-width: 48px;
    height: 48px;
    padding: 0;
  }

  .performance-footer-button[hidden] {
    display: none;
  }

  .performance-connection {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    justify-content: center;
    gap: var(--spectrum-spacing-100);
    font-weight: var(--spectrum-bold-font-weight);
  }

  .performance-connection-label {
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .performance-status-dot {
    flex-shrink: 0;
    width: var(--spectrum-spacing-100);
    height: var(--spectrum-spacing-100);
    border-radius: 50%;
    background: var(--sketch-color-gray-500);
  }

  .performance-connection.connected .performance-status-dot {
    background: var(--spectrum-positive-color-900);
  }

  .performance-footer dl {
    display: flex;
    flex: 1;
    flex-wrap: nowrap;
    gap: var(--spectrum-spacing-200);
    min-width: 0;
    margin: 0;
  }

  .performance-footer dl > div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--spectrum-spacing-50);
    min-width: 0;
    text-align: center;
  }

  .performance-footer dt {
    flex-shrink: 0;
    font-size: var(--spectrum-detail-size-s);
    font-weight: var(--spectrum-detail-sans-serif-font-weight);
    text-transform: uppercase;
    letter-spacing: var(--spectrum-detail-letter-spacing);
    white-space: nowrap;
  }

  .performance-footer dd {
    min-width: 0;
    margin: 0;
    color: var(--sketch-color-gray-900);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 800px) {
    .performance-header {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .performance-nav {
      display: none;
    }

    .performance-menu-toggle {
      display: inline-flex;
    }
  }

  @media (max-width: 640px) {
    .dashboard.performance-view {
      gap: 0;
      padding: 0;
    }

    .performance-header {
      padding: var(--spectrum-spacing-100) var(--spectrum-spacing-200);
      column-gap: var(--spectrum-spacing-200);
    }

    .performance-brand img {
      width: 96px;
      height: 36px;
    }

    .performance-brand {
      min-width: 0;
    }

    @media (max-width: 400px) {
      .performance-header {
        padding-inline: var(--spectrum-spacing-100);
        gap: var(--spectrum-spacing-100);
      }
      .performance-brand img { width: 72px; height: 27px; }
    }

    .performance-footer {
      padding: var(--spectrum-spacing-75) var(--spectrum-spacing-100);
    }

    .performance-content {
      --performance-content-block-padding: var(--spectrum-spacing-300);
      --performance-content-inline-padding: var(--spectrum-spacing-200);
    }

    .performance-live-strum {
      padding: 8px var(--spectrum-spacing-200);
    }
  }

  .config-editor-heading, .config-editor-filename {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .config-editor-heading h1 {
    margin: 0;
    font-size: 20px;
  }

  .config-editor-filename input {
    flex: 1;
    min-width: 120px;
  }

  .config-editor-view > p {
    margin: 0;
  }

  .config-editor-view config-json-editor {
    min-height: 65dvh;
  }

  @media (max-width: 640px) {
    .dashboard {
      padding: 8px;
      gap: 12px;
    }
  }

  /* Header */
  .dashboard-header {
    display: flex;
    flex-direction: row;
    gap: 16px;
    padding: 12px 16px;
    background: var(--sketch-color-gray-100);
    border-radius: 8px;
    align-items: center;
  }

  @media (max-width: 640px) {
    .dashboard-header {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
      padding: 12px;
    }
  }

  .header-logo-container {
    display: flex;
    align-items: center;
    flex-shrink: 0;
  }

  @media (max-width: 640px) {
    .header-logo-container {
      justify-content: center;
    }
  }

  .header-logo {
    height: 130px;
  }

  @media (max-width: 640px) {
    .header-logo {
      height: 80px;
    }
  }

  /* Theme-adaptive logo colors */
  .logo-bg {
    fill: var(--sketch-color-gray-200);
  }

  .logo-title {
    fill: var(--sketch-color-gray-800);
  }

  .logo-subtitle {
    fill: var(--sketch-color-gray-600);
  }

  .logo-line {
    stroke: var(--sketch-color-gray-500);
  }

  .header-content {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1;
    min-width: 0;
  }

  .header-row {
    display: flex;
    justify-content: flex-end;
    align-items: center;
  }

  @media (max-width: 640px) {
    .header-row {
      justify-content: center;
    }
  }

  .header-controls {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }

  @media (max-width: 640px) {
    .header-controls {
      justify-content: center;
    }
  }

  /* Connection UI */
  .connection-row {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }

  @media (max-width: 640px) {
    .connection-row {
      justify-content: center;
      gap: 8px;
    }
  }

  .connection-group {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .connection-error {
    color: var(--sketch-color-red-700);
    overflow-wrap: anywhere;
  }

  @media (max-width: 640px) {
    .performance-disconnected .connection-group sp-textfield {
      flex-basis: 100%;
    }
  }

  .save-button-group {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* Config Header */
  .config-header {
    display: flex;
    align-items: center;
    margin-top: 12px;
  }

  .config-filename {
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--sketch-color-gray-900);
  }

  .config-separator {
    border-top: 1px solid var(--sketch-color-gray-200);
    margin-top: 8px;
  }

  /* Config Management Row */
  .config-row {
    display: flex;
    align-items: center;
    gap: 16px;
    padding-top: 8px;
  }

  .config-management-group {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .config-management-group select.sketch-select {
    min-width: 150px;
  }

  .status-badge {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border-radius: 16px;
    font-size: 0.75rem;
    font-weight: 500;
  }

  .status-badge.connected {
    background: var(--sketch-color-green-100);
    color: var(--sketch-color-green-900);
  }

  .status-badge.disconnected {
    background: var(--sketch-color-gray-200);
    color: var(--sketch-color-gray-700);
  }

  .status-badge.disconnected .status-dot {
    background: var(--sketch-color-gray-500);
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--sketch-color-green-600);
  }

  /* Version Info */
  .version-info {
    display: flex;
    gap: 16px;
    justify-content: flex-end;
    font-size: 0.7rem;
    color: var(--sketch-color-gray-500);
    margin-top: 4px;
  }

  .version-label {
    font-family: monospace;
  }

  /* Disconnected Message */
  .disconnected-message {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 48px 24px;
    color: var(--sketch-color-gray-600);
    font-size: 1rem;
  }

  .disconnected-message p {
    margin: 0;
  }

  /* Panels Grid - main layout for all panels */
  .panels-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
    margin-top: 16px;
    max-width: 100%;
    overflow: hidden;
  }

  @media (max-width: 1024px) {
    .panels-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (max-width: 640px) {
    .panels-grid {
      grid-template-columns: 1fr;
      gap: 12px;
      margin-top: 12px;
    }
  }

  /* MIDI Panel Content */
  .midi-panel-content {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .midi-status-row {
    display: flex;
    justify-content: flex-start;
  }

  /* Strum Main Visualizer */
  .strum-main-visualizer {
    margin-bottom: 16px;
  }

  .strum-visualizer-wrapper {
    display: flex;
    justify-content: center;
    padding: 16px;
  }

  .strum-visualizer-wrapper tablet-visualizer {
    max-width: 600px;
    width: 100%;
  }

  /* Piano styling */
  piano-keys {
    width: 100%;
    max-width: 100%;
  }

  /* Settings Grid - matches visualizers-grid sizing */
  .settings-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }

  @media (max-width: 1024px) {
    .settings-grid {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  @media (max-width: 640px) {
    .settings-grid {
      grid-template-columns: 1fr;
    }
  }

  /* Settings Form */
  .settings-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 8px 0;
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .setting-row label {
    font-size: 0.875rem;
    color: var(--sketch-color-gray-700);
    flex-shrink: 0;
  }

  .setting-row input.sketch-input {
    width: 100px;
  }

  .setting-row select.sketch-select {
    flex: 1;
    min-width: 150px;
  }

  .setting-row input.sketch-checkbox {
    margin: 0;
  }

  /* Chord Progression */
  .chord-progression {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .preset-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .preset-row select.sketch-select {
    flex: 1;
  }

  .chord-buttons {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
  }

  .chord-button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 12px 8px;
    background: var(--sketch-color-gray-100);
    border: 2px solid var(--sketch-color-gray-300);
    border-radius: 8px;
    transition: all 0.15s ease;
  }

  .chord-button.active {
    background: var(--sketch-color-green-100);
    border-color: var(--sketch-color-green-600);
  }

  .chord-button .button-number {
    font-size: 0.7rem;
    color: var(--sketch-color-gray-600);
    margin-bottom: 4px;
  }

  .chord-button .chord-name {
    font-size: 1rem;
    font-weight: 600;
    color: var(--sketch-color-gray-900);
  }

  .chord-button.active .chord-name {
    color: var(--sketch-color-green-800);
  }

  /* Placeholder */
  .placeholder-visualizer {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 48px;
    background: var(--sketch-color-gray-75);
    border-radius: 8px;
    border: 2px dashed var(--sketch-color-gray-300);
  }

  .placeholder-visualizer p {
    margin: 0;
    font-size: 1.25rem;
    color: var(--sketch-color-gray-700);
  }

  .placeholder-hint {
    font-size: 0.875rem !important;
    color: var(--sketch-color-gray-500) !important;
    margin-top: 8px !important;
  }

  /* Visualizers Grid */
  .visualizers-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }

  .visualizer-card {
    background: var(--sketch-color-gray-100);
    border-radius: 12px;
    border: 1px solid var(--sketch-color-gray-200);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    transition: all 0.2s ease;
  }

  .visualizer-card:hover {
    border-color: var(--sketch-color-gray-300);
    box-shadow: 0 6px 12px rgba(0, 0, 0, 0.15);
  }

  .visualizer-card.compact {
    padding: 12px;
  }

  .visualizer-wrapper {
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  /* Performance panel: full-width mappings list above a string strip */
  .performance-layout {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: stretch;
    min-height: 0;
    height: 100%;
  }

  .active-mappings {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-y: auto;
    padding: 4px 0;
  }

  .performance-strip {
    flex: 0 0 auto;
    width: 100%;
  }

  .ps-container {
    position: relative;
    width: 100%;
    height: 80px;
  }

  .ps-container::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 46px;
    height: 1px;
    background: var(--svg-gray-700, #6b7280);
    opacity: 0.35;
  }

  .ps-string {
    position: absolute;
    top: 8px;
    bottom: 30px;
    width: 1.5px;
    background: var(--svg-gray-700, #6b7280);
    opacity: 0.55;
    transform: translateX(-50%);
  }

  .ps-string.plucked {
    width: 3px;
    background: #4ade80;
    opacity: 1;
  }

  .ps-label {
    position: absolute;
    bottom: 4px;
    transform: translateX(-50%);
    font-size: 14px;
    line-height: 1;
    color: var(--svg-gray-500, #9ca3af);
    font-weight: 500;
    white-space: nowrap;
    pointer-events: none;
  }

  .ps-label.plucked {
    color: #4ade80;
    font-weight: 700;
  }

  .ps-indicator {
    position: absolute;
    top: 21px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
    background: #74c0fc;
  }

  .ps-indicator.contact {
    width: 20px;
    height: 20px;
    background: #ff6b6b;
  }

  .performance-strip-empty {
    color: var(--sketch-color-gray-500);
    font-style: italic;
    font-size: 0.85em;
    text-align: center;
    padding: 8px 0;
  }

  .active-mappings-empty {
    color: var(--sketch-color-gray-500);
    font-style: italic;
    font-size: 0.85em;
    padding: 8px 0;
  }

  .stylus-row {
    display: flex;
    gap: 6px;
    margin-bottom: 6px;
  }

  .stylus-row .mapping-chip {
    flex: 1 1 0;
    min-width: 0;
  }

  .buttons-grid {
    column-count: 2;
    column-gap: 6px;
  }

  .buttons-grid .mapping-chip {
    margin-bottom: 4px;
    break-inside: avoid;
  }

  .mapping-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    background: var(--sketch-color-gray-100);
    border-radius: 4px;
    font-size: 0.85em;
    min-width: 0;
    transition: background-color 80ms ease-out;
  }

  .mapping-chip.active {
    background: var(--sketch-color-blue-200, #c7e2ff);
    box-shadow: inset 0 0 0 1px var(--sketch-color-blue-500, #2680eb);
  }

  .mc-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    min-width: 22px;
    height: 22px;
    padding: 0 6px;
    border-radius: 11px;
    background: var(--sketch-color-gray-300);
    color: var(--sketch-color-gray-900);
    font-weight: 700;
    font-size: 0.85em;
    line-height: 1;
  }

  .mc-badge.stylus.primary {
    background: var(--sketch-color-indigo-200, #d8d4ff);
    color: var(--sketch-color-indigo-900, #2c1e7a);
  }

  .mc-badge.stylus.secondary {
    background: var(--sketch-color-magenta-200, #ffd7ec);
    color: var(--sketch-color-magenta-900, #6b1147);
  }

  .mapping-chip.active .mc-badge {
    background: var(--sketch-color-blue-500, #2680eb);
    color: #fff;
  }

  .mc-action {
    color: var(--sketch-color-gray-800);
    font-family: monospace;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1 1 auto;
    min-width: 0;
  }

  .events-panel {
    grid-row: span 1;
  }

  .bytes-panel {
    grid-column: span 3;
  }

  /* Data Values */
  .data-values {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .data-values.compact {
    gap: 4px;
  }

  .data-item {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    background: var(--sketch-color-gray-100);
    border-radius: 4px;
    font-size: 0.75rem;
  }

  .data-label {
    color: var(--sketch-color-gray-600);
    font-weight: 500;
  }

  .data-value {
    color: var(--sketch-color-gray-900);
    font-family: monospace;
  }

  .data-value.zero {
    color: var(--sketch-color-gray-400);
  }

  /* Responsive */
  @media (max-width: 1024px) {
    .visualizers-grid {
      grid-template-columns: repeat(2, 1fr);
    }

    .bytes-panel {
      grid-column: span 2;
    }
  }

  @media (max-width: 640px) {
    .visualizers-grid {
      grid-template-columns: 1fr;
    }

    .bytes-panel {
      grid-column: span 1;
    }

  }

  /* MIDI Input Panel (inside visualizers-grid) */
  .visualizer-card.midi-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px;
  }

  .midi-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .midi-panel-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--sketch-color-gray-900);
  }

  .status-badge.small {
    font-size: 0.8rem;
    padding: 3px 8px;
  }

  .midi-notes {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--sketch-color-blue-100);
    border-radius: 6px;
    font-size: 0.875rem;
  }

  .midi-notes.compact {
    padding: 6px 10px;
    font-size: 0.875rem;
  }

  .midi-notes-label {
    color: var(--sketch-color-blue-900);
    font-weight: 500;
  }

  .midi-notes-value {
    color: var(--sketch-color-blue-900);
    font-family: monospace;
    font-weight: 600;
  }

  .midi-source {
    font-size: 0.8rem;
    color: var(--sketch-color-gray-700);
    font-style: italic;
  }

  .midi-ports-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .midi-ports-label {
    font-size: 0.875rem;
    color: var(--sketch-color-gray-800);
  }

  .midi-ports {
    list-style: none;
    margin: 6px 0 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 150px;
    overflow-y: auto;
  }

  .midi-port-item {
    padding: 6px 10px;
    background: var(--sketch-color-gray-200);
    border-radius: 4px;
    font-family: monospace;
    font-size: 0.875rem;
    color: var(--sketch-color-gray-900);
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .midi-port-item:hover {
    background: var(--sketch-color-gray-300);
  }

  .midi-port-item.selected {
    background: var(--sketch-color-blue-200);
    border-left: 3px solid var(--sketch-color-blue-700);
    color: var(--sketch-color-blue-900);
    font-weight: 600;
  }

  .midi-port-item.active {
    background: var(--sketch-color-green-200);
    border-left: 3px solid var(--sketch-color-green-700);
    color: var(--sketch-color-green-900);
  }

  .midi-port-item.selected.active {
    background: var(--sketch-color-green-200);
    border-left: 3px solid var(--sketch-color-blue-700);
  }

  /* Compact mode (e.g. 800x480 Raspberry Pi display) */
  .dashboard.compact {
    gap: 8px;
    padding: 8px;
    height: 100vh;
    overflow: hidden;
    box-sizing: border-box;
  }

  .compact-nav-row {
    position: relative;
    display: flex;
    gap: 4px;
    align-items: stretch;
  }

  .compact-nav {
    display: flex;
    gap: 4px;
    padding: 4px 4px 12px;
    background: var(--sketch-color-gray-100);
    border-radius: 8px;
    border: 1px solid var(--sketch-color-gray-200);
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: thin;
    flex: 1 1 auto;
    min-width: 0;
  }

  .compact-settings-btn {
    flex: 0 0 auto;
    width: 36px;
    padding: 0;
    border-radius: 8px;
    border: 1px solid var(--sketch-color-gray-200);
    background: var(--sketch-color-gray-100);
    color: var(--sketch-color-gray-800);
    font-size: 1.1rem;
    line-height: 1;
    cursor: pointer;
    user-select: none;
  }

  .compact-settings-btn.active,
  .compact-settings-btn:hover {
    background: var(--sketch-color-gray-200);
  }

  .compact-settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: transparent;
  }

  .compact-settings-popover {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 21;
    min-width: 200px;
    max-height: calc(100vh - 80px);
    overflow-y: auto;
    padding: 6px;
    background: var(--sketch-color-gray-75);
    border: 1px solid var(--sketch-color-gray-300);
    border-radius: 8px;
    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.2);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .compact-settings-header {
    padding: 4px 8px;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--sketch-color-gray-700);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .compact-settings-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 4px;
    font-size: 0.85rem;
    color: var(--sketch-color-gray-900);
    cursor: pointer;
    user-select: none;
  }

  .compact-settings-item:hover {
    background: var(--sketch-color-gray-100);
  }

  .compact-settings-item input {
    margin: 0;
    cursor: pointer;
  }

  .compact-nav-item {
    flex: 0 0 auto;
    padding: 9px 15px;
    border-radius: 6px;
    border: 1px solid var(--sketch-color-gray-300);
    background: var(--sketch-color-gray-75);
    color: var(--sketch-color-gray-700);
    font-size: 1.2rem;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    user-select: none;
  }

  .compact-nav-item.active {
    background: var(--sketch-color-blue-700);
    border-color: var(--sketch-color-blue-700);
    color: var(--sketch-color-gray-50);
  }

  .panels-grid.compact {
    display: flex;
    flex-direction: row;
    align-items: stretch;
    gap: 8px;
    grid-template-columns: none;
    margin-top: 0;
    flex: 1;
    min-height: 0;
  }

  .panels-grid.compact > dashboard-panel {
    display: block;
    flex: 1 1 0;
    min-width: 0;
    min-height: 0;
    order: 2;
    font-size: 1.5em;
  }

  /* Constrain visualizer wrappers so the square aspect ratio cannot push the
     panel taller than the viewport on 480px-class displays. Drive sizing
     primarily by height (the tight axis on 480px screens); aspect-ratio fills
     the width to match. The subtracted value approximates surrounding chrome
     (compact nav + panel header + content padding + data-values row). */
  .dashboard.compact .visualizer-wrapper {
    aspect-ratio: 1;
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: calc(100vh - 220px);
    margin: 0 auto;
  }

  /* Curve visualizers (Velocity / Duration / Pitch) lay out side-by-side in
     compact mode (SVG left, controls right). Give the host a defined height
     so the SVG's max-height:100% has something to resolve against, and the
     curve panel fills the available panel-content area. */
  .dashboard.compact curve-visualizer {
    height: 100%;
    width: 100%;
  }

  /* Settings forms (Strumming Settings, Strum Release) lay out as 2 columns
     in compact mode to use horizontal space instead of scrolling vertically. */
  .dashboard.compact .settings-form {
    display: grid;
    grid-template-columns: 1fr 1fr;
    column-gap: 16px;
    row-gap: 23px;
  }

  .dashboard.compact .settings-form .setting-row label {
    flex: 0 0 50%;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dashboard.compact .settings-form .setting-row select.sketch-select,
  .dashboard.compact .settings-form .setting-row input.sketch-input {
    min-width: 0;
    width: auto;
    flex: 1;
  }



  .compact-caret {
    flex: 0 0 auto;
    align-self: stretch;
    width: 36px;
    border: 1px solid var(--sketch-color-gray-300);
    border-radius: 6px;
    background: var(--sketch-color-gray-100);
    color: var(--sketch-color-gray-800);
    font-size: 2rem;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    user-select: none;
    opacity: 0.85;
  }

  .compact-caret:hover:not(:disabled) {
    background: var(--sketch-color-gray-200);
    opacity: 1;
  }

  .compact-caret:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .compact-caret.prev {
    order: 1;
  }

  .compact-caret.next {
    order: 3;
  }

`;
