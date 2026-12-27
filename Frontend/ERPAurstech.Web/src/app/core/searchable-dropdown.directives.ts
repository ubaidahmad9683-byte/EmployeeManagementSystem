import {
  ComponentRef,
  Directive,
  AfterContentInit,
  ElementRef,
  HostListener,
  OnDestroy,
  Renderer2,
  ViewContainerRef,
  inject,
} from '@angular/core';
import { ConnectedPosition, Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { MatOption, MatSelect } from '@angular/material/select';
import { Subscription } from 'rxjs';
import {
  SearchableDropdownOption,
  SearchableDropdownPanelComponent,
} from './searchable-dropdown-panel.component';

const dropdownPositions: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 2 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -2 },
];

@Directive({
  selector: 'mat-select',
  standalone: true,
})
export class SearchableMatSelectDirective implements AfterContentInit, OnDestroy {
  private readonly matSelect = inject(MatSelect);
  private readonly renderer = inject(Renderer2);

  private readonly subscriptions = new Subscription();
  private searchRoot: HTMLElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private noResults: HTMLElement | null = null;
  private removeInputListener: (() => void) | null = null;
  private removeKeydownListener: (() => void) | null = null;
  private originalDisplay = new Map<HTMLElement, string>();
  private visibleOptions: MatOption[] = [];
  private activeOptionIndex = 0;
  private activeOptionElement: HTMLElement | null = null;

  constructor() {
    this.subscriptions.add(
      this.matSelect.openedChange.subscribe(open => {
        if (open) {
          setTimeout(() => this.openSearchPanel());
        } else {
          this.closeSearchPanel();
        }
      }),
    );
    this.subscriptions.add(this.matSelect.selectionChange.subscribe(() => this.refreshOptions()));
  }

  ngAfterContentInit(): void {
    this.subscriptions.add(this.matSelect.options.changes.subscribe(() => this.refreshOptions()));
    this.refreshOptions();
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.closeSearchPanel();
  }

  private openSearchPanel(): void {
    if (this.searchRoot) return;

    const panel = this.matSelect.panel?.nativeElement as HTMLElement | undefined;
    if (!panel || !this.matSelect.panelOpen) return;

    const root = this.renderer.createElement('div') as HTMLDivElement;
    const input = this.renderer.createElement('input') as HTMLInputElement;
    const noResults = this.renderer.createElement('p') as HTMLParagraphElement;
    this.renderer.addClass(root, 'app-mat-select-search');
    this.renderer.addClass(input, 'app-mat-select-search-input');
    this.renderer.addClass(noResults, 'app-mat-select-no-results');
    this.renderer.setAttribute(input, 'type', 'search');
    this.renderer.setAttribute(input, 'placeholder', 'Search options');
    this.renderer.setAttribute(input, 'aria-label', this.matSelect.ariaLabel || 'Search options');
    this.renderer.setAttribute(noResults, 'role', 'status');
    this.renderer.setProperty(noResults, 'textContent', 'No results found');
    this.renderer.appendChild(root, input);
    this.renderer.appendChild(root, noResults);
    this.renderer.insertBefore(panel, root, panel.firstChild);

    this.searchRoot = root;
    this.searchInput = input;
    this.noResults = noResults;
    this.removeInputListener = this.renderer.listen(input, 'input', () => {
      this.activeOptionIndex = 0;
      this.refreshOptions();
    });
    this.removeKeydownListener = this.renderer.listen(input, 'keydown', event =>
      this.onSearchKeydown(event as KeyboardEvent),
    );
    this.refreshOptions();
    input.focus();
  }

  private refreshOptions(): void {
    if (!this.searchRoot || !this.searchInput || !this.noResults) return;

    const panel = this.matSelect.panel?.nativeElement as HTMLElement | undefined;
    if (!panel) return;

    const query = this.searchInput.value.trim().toLowerCase();
    const optionElements = panel.querySelectorAll<HTMLElement>('.mat-mdc-option');
    let visibleCount = 0;
    this.visibleOptions = [];
    this.matSelect.options.toArray().forEach((option, index) => {
      const element = optionElements.item(index);
      if (!element) return;
      if (!this.originalDisplay.has(element)) {
        this.originalDisplay.set(element, element.style.display);
      }

      const matches = option.viewValue.toLowerCase().includes(query);
      const originalDisplay = this.originalDisplay.get(element) ?? '';
      if (matches) {
        if (originalDisplay) this.renderer.setStyle(element, 'display', originalDisplay);
        else this.renderer.removeStyle(element, 'display');
        if (!option.disabled) this.visibleOptions.push(option);
      } else {
        this.renderer.setStyle(element, 'display', 'none');
      }
      if (matches) visibleCount++;
    });

    if (this.activeOptionIndex >= this.visibleOptions.length) {
      this.activeOptionIndex = Math.max(0, this.visibleOptions.length - 1);
    }
    this.updateActiveOption(optionElements);
    this.renderer.setStyle(this.noResults, 'display', visibleCount ? 'none' : 'block');
  }

  private onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.matSelect.close();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      if (this.visibleOptions.length) {
        this.activeOptionIndex =
          (this.activeOptionIndex + direction + this.visibleOptions.length) %
          this.visibleOptions.length;
        this.refreshOptions();
      }
      return;
    }

    if (event.key !== 'Enter' || !this.visibleOptions.length) return;

    event.preventDefault();
    event.stopPropagation();
    const option = this.visibleOptions[this.activeOptionIndex];
    if (this.matSelect.multiple && option.selected) option.deselect();
    else option.select();

    if (!this.matSelect.multiple) this.matSelect.close();
    else this.refreshOptions();
  }

  private updateActiveOption(optionElements: NodeListOf<HTMLElement>): void {
    if (this.activeOptionElement) {
      this.renderer.removeClass(this.activeOptionElement, 'app-mat-select-option-active');
      this.activeOptionElement = null;
    }
    if (!this.visibleOptions.length) return;

    const optionIndex = this.matSelect.options.toArray().indexOf(this.visibleOptions[this.activeOptionIndex]);
    this.activeOptionElement = optionElements.item(optionIndex);
    if (this.activeOptionElement) {
      this.renderer.addClass(this.activeOptionElement, 'app-mat-select-option-active');
    }
  }

  private closeSearchPanel(): void {
    this.removeInputListener?.();
    this.removeInputListener = null;
    this.removeKeydownListener?.();
    this.removeKeydownListener = null;

    for (const [element, display] of this.originalDisplay) {
      if (display) this.renderer.setStyle(element, 'display', display);
      else this.renderer.removeStyle(element, 'display');
    }
    this.originalDisplay.clear();
    if (this.activeOptionElement) {
      this.renderer.removeClass(this.activeOptionElement, 'app-mat-select-option-active');
    }
    this.activeOptionElement = null;
    this.visibleOptions = [];
    this.activeOptionIndex = 0;

    if (this.searchRoot?.parentElement) {
      this.renderer.removeChild(this.searchRoot.parentElement, this.searchRoot);
    }
    this.searchRoot = null;
    this.searchInput = null;
    this.noResults = null;
  }
}

@Directive({
  selector: 'select',
  standalone: true,
})
export class SearchableNativeSelectDirective implements OnDestroy {
  private readonly select = inject(ElementRef<HTMLSelectElement>).nativeElement;
  private readonly overlay = inject(Overlay);
  private readonly viewContainerRef = inject(ViewContainerRef);

  private panelSubscriptions = new Subscription();
  private panelRef: ComponentRef<SearchableDropdownPanelComponent> | null = null;
  private overlayRef: OverlayRef | null = null;
  private optionMap = new Map<SearchableDropdownOption, HTMLOptionElement>();
  private optionsObserver: MutationObserver | null = null;

  constructor() {
    if (typeof MutationObserver !== 'undefined') {
      this.optionsObserver = new MutationObserver(() => this.refreshOptions());
      this.optionsObserver.observe(this.select, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['disabled', 'label', 'value'],
      });
    }
  }

  @HostListener('pointerdown', ['$event'])
  onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.select.matches(':disabled')) return;

    event.preventDefault();
    this.select.focus({ preventScroll: true });
    this.openSearchPanel();
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (this.select.matches(':disabled')) return;
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }

    event.preventDefault();
    this.openSearchPanel();
  }

  @HostListener('change')
  onChange(): void {
    this.refreshOptions();
  }

  ngOnDestroy(): void {
    this.optionsObserver?.disconnect();
    this.closeSearchPanel();
  }

  private openSearchPanel(): void {
    if (this.overlayRef || this.select.matches(':disabled')) return;

    const width = this.select.getBoundingClientRect().width;
    this.overlayRef = this.overlay.create({
      positionStrategy: this.overlay.position()
        .flexibleConnectedTo(this.select)
        .withPositions(dropdownPositions)
        .withPush(true)
        .withFlexibleDimensions(false),
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      hasBackdrop: false,
      width: Math.max(width, 160),
      maxHeight: 'min(var(--app-dropdown-menu-max-height), 60vh)',
      panelClass: 'app-searchable-dropdown-overlay',
    });

    this.panelRef = this.overlayRef.attach(
      new ComponentPortal(SearchableDropdownPanelComponent, this.viewContainerRef),
    );
    this.panelRef.setInput('ariaLabel', this.select.getAttribute('aria-label') || 'options');
    this.panelRef.setInput('multiple', this.select.multiple);
    this.panelSubscriptions = new Subscription();
    this.panelSubscriptions.add(
      this.panelRef.instance.optionSelected.subscribe(option => this.selectOption(option)),
    );
    this.panelSubscriptions.add(this.panelRef.instance.dismissed.subscribe(() => this.closeSearchPanel()));
    this.panelSubscriptions.add(this.overlayRef.outsidePointerEvents().subscribe(event => {
      if (event.target instanceof Node && this.select.contains(event.target)) return;
      this.closeSearchPanel();
    }));
    this.refreshOptions();
  }

  private refreshOptions(): void {
    if (!this.panelRef) return;

    this.optionMap.clear();
    const options: SearchableDropdownOption[] = [];
    for (let index = 0; index < this.select.options.length; index++) {
      const option = this.select.options.item(index);
      if (!option) continue;

      const optgroupDisabled =
        option.parentElement?.tagName === 'OPTGROUP' &&
        (option.parentElement as HTMLOptGroupElement).disabled;
      const item: SearchableDropdownOption = {
        value: option.value,
        label: option.label.trim() || option.textContent?.trim() || option.value,
        disabled: option.disabled || optgroupDisabled,
        selected: option.selected,
      };
      this.optionMap.set(item, option);
      options.push(item);
    }

    this.panelRef.setInput('options', options);
    this.panelRef.setInput('multiple', this.select.multiple);
  }

  private selectOption(item: SearchableDropdownOption): void {
    const option = this.optionMap.get(item);
    if (!option || option.disabled) return;

    if (this.select.multiple) {
      option.selected = !option.selected;
    } else {
      this.select.value = option.value;
    }

    this.select.dispatchEvent(new Event('input', { bubbles: true }));
    this.select.dispatchEvent(new Event('change', { bubbles: true }));

    if (this.select.multiple) {
      this.refreshOptions();
    } else {
      this.closeSearchPanel();
      this.select.focus({ preventScroll: true });
    }
  }

  private closeSearchPanel(): void {
    this.panelSubscriptions.unsubscribe();
    this.panelSubscriptions = new Subscription();
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.panelRef = null;
    this.optionMap.clear();
  }
}
