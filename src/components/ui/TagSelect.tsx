import { Text } from './Text';
import {useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode} from 'react';
import {ChevronDown, ChevronsUpDown, X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {cn} from '../../lib/utils';
import {FLOATING_MENU_HIDDEN_STYLE, FLOATING_MENU_Z_INDEX, useAnchoredPosition} from './anchoredPosition';

export interface TagSelectOption {
  value: string;
  label?: string;
  /** Cabeçalho de grupo: aparece na lista e não entra na seleção. */
  disabled?: boolean;
  /** Recuo visual, para um item que fica sob o anterior (ex.: quadro sob a série). */
  indent?: boolean;
  /** Agrupa o item a um cabeçalho, para a busca manter a seção junta. */
  group?: string;
}

export interface TagSelectProps {
  label: string;
  hint?: string;
  values: string[];
  onChange: (values: string[]) => void;
  options?: TagSelectOption[];
  creatable?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  maxSelections?: number;
  id?: string;
  /** Mantém o rótulo só para leitor de tela, quando a tela já mostra um título próprio. */
  hideLabel?: boolean;
  /** Permite digitar para filtrar as opções sem criar valores novos. */
  searchable?: boolean;
  leadingIcon?: ReactNode;
  controlClassName?: string;
}

export function normalizeTagToken(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

export function appendUniqueTag(list: string[], rawValue: string) {
  const value = normalizeTagToken(rawValue);
  if (!value) return list;
  if (list.some(item => item.toLowerCase() === value.toLowerCase())) return list;
  return [...list, value];
}

export function removeTag(list: string[], value: string) {
  return list.filter(item => item !== value);
}

export function TagPill({
  label,
  onRemove,
  disabled = false,
  className,
}: {
  label: string;
  onRemove?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Text variant="label" as="span"
      className={cn(
        'tag-pill inline-flex max-w-full items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 ',
        className
      )}
    >
      <span className="truncate">{label}</span>
      {onRemove && !disabled ? (
        <button
          type="button"
          onClick={event => {
            event.stopPropagation();
            onRemove();
          }}
          className="relative rounded-[var(--radius-input)] p-0.5 text-[var(--tag-text)]/70 transition before:absolute before:-inset-2 before:content-[''] hover:bg-[var(--tag-bg-hover)] hover:text-[var(--tag-text)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] pointer-coarse:before:-inset-3"
          aria-label={`Remover ${label}`}
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </Text>
  );
}

export function TagSelect({
  label,
  hint,
  values,
  onChange,
  options = [],
  creatable = false,
  placeholder = 'Selecione uma ou mais opções',
  disabled = false,
  className,
  maxSelections,
  id,
  hideLabel = false,
  searchable = false,
  leadingIcon,
  controlClassName,
}: TagSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const interactingWithListRef = useRef(false);
  // A lista vai num portal: nenhum `overflow` (folha, card, painel) a corta, e ela abre para
  // cima quando falta espaço embaixo.
  const position = useAnchoredPosition(open && !disabled, controlRef, listRef);
  const fieldId = id || label.toLowerCase().replace(/\s+/g, '-');

  const optionMap = useMemo(
    () => new Map(options.map(option => [option.value, option.label ?? option.value])),
    [options]
  );

  const availableOptions = useMemo(() => {
    const termo = query.trim().toLowerCase();
    const selecionada = (option: TagSelectOption) =>
      !option.disabled && values.some(value => value.toLowerCase() === option.value.toLowerCase());
    const textoDe = (option: TagSelectOption) => (option.label ?? option.value).toLowerCase();
    const serve = (option: TagSelectOption) => !termo || textoDe(option).includes(termo);
    if (!termo) return options.filter(option => option.disabled || !selecionada(option));
    const cabecalhosQueServem = new Set(
      options.filter(option => option.disabled && serve(option)).map(option => option.group ?? option.value),
    );
    const gruposComItem = new Set(
      options.filter(option => !option.disabled && serve(option)).map(option => option.group).filter(Boolean),
    );
    return options.filter(option => {
      if (option.disabled) {
        const grupo = option.group ?? option.value;
        return cabecalhosQueServem.has(grupo) || gruposComItem.has(grupo);
      }
      if (selecionada(option)) return false;
      if (serve(option)) return true;
      return Boolean(option.group && cabecalhosQueServem.has(option.group));
    });
  }, [options, query, values]);

  const canAddMore = maxSelections ? values.length < maxSelections : true;
  const showInput = (creatable || searchable) && canAddMore;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !listRef.current?.contains(target)) {
        // Texto digitado e não confirmado vira valor ao sair: senão a tag some sem aviso.
        if (creatable && query.trim()) addValue(query);
        setOpen(false);
        setQuery('');
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, creatable, values]);

  const addValue = (rawValue: string) => {
    const normalizedValue = normalizeTagToken(rawValue);
    if (!normalizedValue) return;
    const matchedOption = options.find(
      option =>
        !option.disabled &&
        (option.value.toLowerCase() === normalizedValue.toLowerCase() ||
          (option.label ?? option.value).toLowerCase() === normalizedValue.toLowerCase()),
    );
    const resolvedValue = matchedOption ? matchedOption.value : normalizedValue;
    if (maxSelections === 1) {
      if (values[0]?.toLowerCase() === resolvedValue.toLowerCase()) return;
      onChange([resolvedValue]);
      setQuery('');
      return;
    }
    const next = appendUniqueTag(values, resolvedValue);
    if (next.length === values.length) return;
    if (maxSelections && next.length > maxSelections) return;
    onChange(next);
    setQuery('');
  };

  const removeValue = (value: string) => {
    onChange(removeTag(values, value));
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      if (!query.trim()) return;
      if (creatable) {
        addValue(query);
      } else {
        const primeira = availableOptions.find(option => !option.disabled);
        if (primeira) addValue(primeira.value);
      }
      return;
    }

    if (event.key === 'Backspace' && !query && values.length > 0) {
      removeValue(values[values.length - 1]);
    }

    if (event.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };

  const toggleOption = (value: string) => {
    if (options.some(option => option.value === value && option.disabled)) return;
    if (values.some(item => item.toLowerCase() === value.toLowerCase())) {
      removeValue(value);
      return;
    }
    addValue(value);
    if (maxSelections === 1) {
      setOpen(false);
    }
  };

  const handleControlClick = (event: MouseEvent<HTMLDivElement>) => {
    if (disabled) return;
    // O foco no campo de busca já abriu a lista; alternar aqui fecharia no mesmo clique.
    if (event.target === inputRef.current) {
      setOpen(true);
      return;
    }
    setOpen(previous => !previous);
    if (!open) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const normalizedQuery = normalizeTagToken(query);
  const creatableMatch = normalizedQuery
    ? !options.some(
        option =>
          option.value.toLowerCase() === normalizedQuery.toLowerCase() ||
          (option.label ?? option.value).toLowerCase() === normalizedQuery.toLowerCase(),
      ) &&
      !values.some(value => value.toLowerCase() === normalizedQuery.toLowerCase())
    : false;

  return (
    <div className={cn('space-y-1.5', className)} ref={containerRef}>
      <label
        htmlFor={fieldId}
        className={hideLabel ? 'sr-only' : 'block t-body-strong text-[var(--text-primary)]'}
      >
        {label}
      </label>
      {hint && !hideLabel ? <Text variant="secondary" as="p" className="text-[var(--text-tertiary)]">{hint}</Text> : null}

      <div className="relative">
        {/* Sem busca não há campo de texto: o próprio controle recebe foco e abre com o teclado. */}
        <div
          ref={controlRef}
          role="combobox"
          id={showInput ? undefined : fieldId}
          tabIndex={showInput || disabled ? undefined : 0}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={`${fieldId}-listbox`}
          aria-disabled={disabled || undefined}
          onClick={handleControlClick}
          onKeyDown={showInput ? undefined : event => {
            if (disabled) return;
            if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
          className={cn(
            'tag-select-control flex w-full items-center gap-2 rounded-[var(--radius-input)] border border-[var(--border-input)] bg-[var(--bg-elevated)] px-3 transition-colors hover:border-[var(--text-tertiary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
            maxSelections === 1
              ? 'min-h-[var(--control-height-mobile)] py-0 pr-10 md:min-h-[var(--control-height)]'
              : 'min-h-10 py-2',
            showInput ? 'cursor-text' : 'cursor-pointer',
            open && 'border-[var(--border-strong)] shadow-[var(--focus-ring)]',
            disabled && 'cursor-not-allowed opacity-60',
            controlClassName
          )}
        >
          {leadingIcon ? (
            <span className="flex shrink-0 text-[var(--text-tertiary)]" aria-hidden>{leadingIcon}</span>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {values.map(value => (
              <TagPill
                key={value}
                label={optionMap.get(value) ?? value}
                onRemove={() => removeValue(value)}
                disabled={disabled}
              />
            ))}

            {showInput ? (
              <input
                ref={inputRef}
                id={fieldId}
                type="text"
                value={query}
                disabled={disabled}
                onChange={event => {
                  setQuery(event.target.value);
                  if (!open) setOpen(true);
                }}
                onKeyDown={handleInputKeyDown}
                onFocus={() => setOpen(true)}
                onBlur={event => {
                  if (interactingWithListRef.current) {
                    window.setTimeout(() => {
                      interactingWithListRef.current = false;
                    }, 0);
                    return;
                  }
                  if (!creatable || !query.trim()) return;
                  const next = event.relatedTarget as Node | null;
                  if (containerRef.current?.contains(next) || listRef.current?.contains(next)) return;
                  addValue(query);
                }}
                placeholder={values.length === 0 ? placeholder : ''}
                className="input-plain min-w-[120px] flex-1 bg-transparent px-0 py-0.5 t-body text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
              />
            ) : values.length === 0 ? (
              <Text variant="secondary" as="span" className="text-[var(--text-tertiary)]">{placeholder}</Text>
            ) : null}
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={event => {
              event.stopPropagation();
              setOpen(previous => !previous);
            }}
            className="shrink-0 inline-flex items-center justify-center rounded-[var(--radius-input)] p-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-[var(--text-tertiary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            aria-label={open ? 'Fechar opções' : 'Abrir opções'}
          >
            {maxSelections === 1 ? <ChevronDown className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
          </button>
        </div>

        {open && !disabled && typeof document !== 'undefined' ? createPortal(
          <div
            ref={listRef}
            id={`${fieldId}-listbox`}
            role="listbox"
            data-placement={position?.placement}
            style={position?.style ?? FLOATING_MENU_HIDDEN_STYLE}
            className={cn(
              'fixed overflow-y-auto overscroll-contain rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] py-1 shadow-[var(--shadow-dropdown)]',
              FLOATING_MENU_Z_INDEX,
            )}
          >
            {availableOptions.length > 0 ? (
              availableOptions.map(option => (
                option.disabled ? (
                  <div
                    key={option.value}
                    role="presentation"
                    className="px-3 pb-1 pt-2 t-meta text-[var(--text-tertiary)]"
                  >
                    {option.label ?? option.value}
                  </div>
                ) : (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    onMouseDown={event => event.preventDefault()}
                    onPointerDown={() => {
                      interactingWithListRef.current = true;
                    }}
                    onClick={() => {
                      interactingWithListRef.current = false;
                      toggleOption(option.value);
                    }}
                    className={cn(
                      'flex w-full items-center py-2 pointer-coarse:min-h-11 text-left t-body text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                      option.indent ? 'pr-3 pl-8' : 'px-3',
                    )}
                  >
                    {option.label ?? option.value}
                  </button>
                )
              ))
            ) : null}

            {creatable && creatableMatch ? (
              <button
                type="button"
                onMouseDown={event => event.preventDefault()}
                onPointerDown={() => {
                  interactingWithListRef.current = true;
                }}
                onClick={() => {
                  interactingWithListRef.current = false;
                  addValue(normalizedQuery);
                }}
                className="flex w-full items-center px-3 py-2 text-left t-body text-[var(--text-primary)] transition hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                Adicionar &quot;{normalizedQuery}&quot;
              </button>
            ) : null}

            {availableOptions.length === 0 && !(creatable && creatableMatch) ? (
              <Text variant="secondary" as="p" className="px-3 py-2 text-[var(--text-tertiary)]">Nenhuma opção disponível</Text>
            ) : null}
          </div>,
          document.body,
        ) : null}
      </div>
    </div>
  );
}
