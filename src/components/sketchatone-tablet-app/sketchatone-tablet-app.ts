import { LitElement, html } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import '../../design-system/tokens.css';
import { styles } from './sketchatone-tablet-app.styles.js';
// Import sketchatone dashboard component
import '../sketchatone-dashboard/sketchatone-dashboard.js';

type ThemeColor = 'light' | 'dark';

/**
 * Sketchatone Tablet App (WebSocket Mode)
 *
 * WebSocket-only tablet viewer. Receives pre-processed tablet events
 * via WebSocket from the Sketchatone tablet server CLI.
 *
 * No WebHID support, no config loading needed - all data comes from the socket.
 */
@customElement('sketchatone-tablet-app')
export class SketchatoneTabletApp extends LitElement {
  static styles = styles;

  @state()
  private themeColor: ThemeColor = 'light';

  @state()
  private pathname = window.location.pathname;

  @state()
  private websocketConnected = false;

  connectedCallback() {
    super.connectedCallback();
    this.handleRouteChange();
    window.addEventListener('popstate', this.handleRouteChange);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('popstate', this.handleRouteChange);
  }

  private handleRouteChange = () => {
    if (this.websocketConnected && (window.location.pathname === '/' || window.location.pathname === '/index.html')) {
      const url = new URL(window.location.href);
      url.pathname = '/perform';
      window.history.replaceState(null, '', url);
    }
    this.pathname = window.location.pathname;
  };

  private handleConnectionChange(event: CustomEvent<{ connected: boolean }>) {
    this.websocketConnected = event.detail.connected;
    this.handleRouteChange();
  }

  private handleNavigate(event: CustomEvent<{ path: '/perform' | '/strum-settings' | '/system' | '/actions' | '/chords' | '/panels' }>) {
    if (!this.websocketConnected) return;
    if (window.location.pathname !== event.detail.path) {
      const url = new URL(window.location.href);
      url.pathname = event.detail.path;
      window.history.pushState(null, '', url);
    }
    this.handleRouteChange();
  }

  constructor() {
    super();
    // Check for saved preference or system preference
    const saved = localStorage.getItem('sketchatone-theme') as ThemeColor | null;
    if (saved) {
      this.themeColor = saved;
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      this.themeColor = 'dark';
    }
    this._updateDocumentBackground();
  }

  private _updateDocumentBackground() {
    // Update document background to match theme for overscroll areas
    const bgColor = this.themeColor === 'dark' ? '#1a1a1a' : '#f5f7fa';
    document.documentElement.style.backgroundColor = bgColor;
    document.body.style.backgroundColor = bgColor;
    // Update theme class for scrollbar styling
    document.documentElement.classList.remove('light-theme', 'dark-theme');
    document.documentElement.classList.add(`${this.themeColor}-theme`);
  }

  private _toggleTheme() {
    this.themeColor = this.themeColor === 'light' ? 'dark' : 'light';
    localStorage.setItem('sketchatone-theme', this.themeColor);
    this._updateDocumentBackground();
  }

  render() {
    return html`
      <div class="sketch-theme">
        <div class="app">
          <div class="page-content">
            <sketchatone-dashboard
              app-title="Sketchatone Dashboard"
              .autoConnect=${true}
              .view=${this.pathname === '/panels' ? 'dashboard'
                : this.pathname === '/strum-settings' ? 'strum-settings'
                : this.pathname === '/system' ? 'system' : this.pathname === '/actions' ? 'actions'
                  : this.pathname === '/chords' ? 'chords' : 'performance'}
              .themeColor=${this.themeColor}
              @navigate=${this.handleNavigate}
              @connection-change=${this.handleConnectionChange}
              @theme-toggle=${this._toggleTheme}>
            </sketchatone-dashboard>
          </div>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sketchatone-tablet-app': SketchatoneTabletApp;
  }
}
