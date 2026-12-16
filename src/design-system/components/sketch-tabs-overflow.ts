import { css, html, LitElement } from 'lit';
import { customElement } from 'lit/decorators.js';
import type { Tabs } from '@spectrum-web-components/tabs';

@customElement('sketch-tabs-overflow')
export class SketchTabsOverflow extends LitElement {
  static styles = css`
    :host {
      display: block;
      min-width: 0;
      width: 100%;
    }

    ::slotted(sp-tabs) { min-width: 0; }
  `;

  private resizeObserver = new ResizeObserver(() => { void this.revealSelection(); });

  private get tabs() {
    return this.querySelector<Tabs>('sp-tabs');
  }

  connectedCallback() {
    super.connectedCallback();
    this.resizeObserver.observe(this);
    this.addEventListener('focusin', this.revealFocusedTab);
    this.addEventListener('change', this.revealSelection);
  }

  disconnectedCallback() {
    this.resizeObserver.disconnect();
    this.removeEventListener('focusin', this.revealFocusedTab);
    this.removeEventListener('change', this.revealSelection);
    super.disconnectedCallback();
  }

  protected firstUpdated() {
    void this.syncTabs();
  }

  private async syncTabs() {
    const tabs = this.tabs;
    if (tabs) {
      tabs.enableTabsScroll = true;
    }
    await this.revealSelection();
  }

  private revealFocusedTab = (event: FocusEvent) => {
    const tab = event.composedPath().find((target): target is HTMLElement =>
      target instanceof HTMLElement && target.localName === 'sp-tab');
    if (tab) this.revealTab(tab);
  };

  private revealSelection = async () => {
    const tabs = this.tabs;
    if (tabs) {
      await tabs.updateComplete;
      const selected = tabs.querySelector<HTMLElement>('sp-tab[selected]');
      if (selected) this.revealTab(selected);
    }
  };

  private revealTab(tab: HTMLElement) {
    const tabs = this.tabs;
    if (!tabs) return;
    const viewport = tabs.getBoundingClientRect();
    const bounds = tab.getBoundingClientRect();
    const delta = bounds.left < viewport.left ? Math.floor(bounds.left - viewport.left)
      : Math.max(0, Math.ceil(bounds.right - viewport.right));
    tabs.scrollTabs(delta, 'auto');
  }

  render() {
    return html`<slot @slotchange=${this.syncTabs}></slot>`;
  }
}
