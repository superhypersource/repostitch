import { useEffect, useRef, type MutableRefObject } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { javascript } from '@codemirror/lang-javascript';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { json } from '@codemirror/lang-json';
import { tags as t } from '@lezer/highlight';

export interface CodeMirrorEditorProps {
  filePath: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSave: () => void;
  openSearchRef?: MutableRefObject<(() => void) | null>;
}

const repoStitchTheme = EditorView.theme(
  {
    '&': {
      color: '#FAFAFA',
      backgroundColor: '#09090B',
      height: '100%',
      fontSize: '12.5px',
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.6',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      caretColor: '#06B6D4',
      padding: '10px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#06B6D4',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(139, 92, 246, 0.28)',
    },
    '.cm-panels': {
      backgroundColor: '#18181B',
      color: '#FAFAFA',
      borderBottom: '1px solid #27272A',
    },
    '.cm-panels.cm-panels-top': {
      borderBottom: '1px solid #27272A',
    },
    '.cm-search': {
      fontSize: '12px',
      padding: '6px 10px',
    },
    '.cm-search input, .cm-search button': {
      backgroundColor: '#09090B',
      color: '#FAFAFA',
      border: '1px solid #3F3F46',
      borderRadius: '4px',
      padding: '2px 6px',
    },
    '.cm-search button:hover': {
      borderColor: '#8B5CF6',
    },
    '.cm-searchMatch': {
      backgroundColor: 'rgba(6, 182, 212, 0.25)',
      outline: '1px solid rgba(6, 182, 212, 0.5)',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'rgba(139, 92, 246, 0.45)',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.035)',
    },
    '.cm-selectionMatch': {
      backgroundColor: 'rgba(6, 182, 212, 0.18)',
    },
    '.cm-gutters': {
      backgroundColor: '#0D0D10',
      color: '#71717A',
      borderRight: '1px solid #27272A',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: '#18181B',
      color: '#E4E4E7',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: '#18181B',
      border: '1px solid #3F3F46',
      color: '#A1A1AA',
    },
  },
  { dark: true }
);

const repoStitchHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.moduleKeyword], color: '#C084FC' },
  { tag: [t.name, t.deleted, t.character, t.macroName], color: '#E4E4E7' },
  { tag: [t.propertyName], color: '#67E8F9' },
  { tag: [t.function(t.variableName), t.labelName], color: '#38BDF8' },
  { tag: [t.color, t.constant(t.name), t.standard(t.name)], color: '#F59E0B' },
  { tag: [t.definition(t.name), t.separator], color: '#FAFAFA' },
  { tag: [t.typeName, t.className, t.changed, t.annotation, t.self, t.namespace], color: '#FBBF24' },
  { tag: [t.number, t.bool, t.null], color: '#FB923C' },
  { tag: [t.operator, t.operatorKeyword, t.url, t.escape, t.regexp], color: '#22D3EE' },
  { tag: [t.meta, t.comment], color: '#71717A', fontStyle: 'italic' },
  { tag: [t.string, t.inserted], color: '#34D399' },
  { tag: [t.tagName], color: '#F472B6' },
  { tag: [t.attributeName], color: '#A78BFA' },
  { tag: [t.attributeValue], color: '#34D399' },
  { tag: [t.angleBracket, t.punctuation], color: '#A1A1AA' },
  { tag: t.invalid, color: '#F87171', textDecoration: 'underline' },
]);

export function getLanguageLabel(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'TSX';
  if (lower.endsWith('.ts')) return 'TypeScript';
  if (lower.endsWith('.jsx')) return 'JSX';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'JavaScript';
  if (lower.endsWith('.css')) return 'CSS';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'HTML';
  if (lower.endsWith('.json')) return 'JSON';
  if (lower.endsWith('.md')) return 'Markdown';
  return 'Plain Text';
}

function getLanguageExtension(filePath: string): Extension[] {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) {
    return [javascript({ typescript: true, jsx: true })];
  }
  if (lower.endsWith('.ts')) {
    return [javascript({ typescript: true, jsx: false })];
  }
  if (lower.endsWith('.jsx')) {
    return [javascript({ typescript: false, jsx: true })];
  }
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return [javascript({ typescript: false, jsx: false })];
  }
  if (lower.endsWith('.css')) {
    return [css()];
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return [html()];
  }
  if (lower.endsWith('.json')) {
    return [json()];
  }
  return [];
}

export function CodeMirrorEditor({
  filePath,
  value,
  onChange,
  onSave,
  openSearchRef,
}: CodeMirrorEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const lastFilePathRef = useRef(filePath);

  onChangeRef.current = onChange;
  onSaveRef.current = onSave;

  const createState = (doc: string, pathForLang: string) =>
    EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        indentOnInput(),
        bracketMatching(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        search({ top: true }),
        repoStitchTheme,
        syntaxHighlighting(repoStitchHighlightStyle),
        ...getLanguageExtension(pathForLang),
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              onSaveRef.current();
              return true;
            },
          },
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const view = new EditorView({
      state: createState(value, filePath),
      parent,
    });

    viewRef.current = view;
    lastFilePathRef.current = filePath;

    if (openSearchRef) {
      openSearchRef.current = () => {
        openSearchPanel(view);
        view.focus();
      };
    }

    return () => {
      if (openSearchRef) {
        openSearchRef.current = null;
      }
      view.destroy();
      viewRef.current = null;
    };
    // Mount once; file swaps and value updates are synchronized below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    if (lastFilePathRef.current !== filePath) {
      lastFilePathRef.current = filePath;
      view.setState(createState(value, filePath));
      return;
    }

    const currentDoc = view.state.doc.toString();
    if (currentDoc !== value) {
      view.dispatch({
        changes: {
          from: 0,
          to: currentDoc.length,
          insert: value,
        },
      });
    }
  }, [filePath, value]);

  return (
    <div
      ref={containerRef}
      data-testid="codemirror-editor-host"
      aria-label={`Code editor for ${filePath}`}
      className="flex-1 min-h-0 overflow-hidden bg-background"
    />
  );
}
