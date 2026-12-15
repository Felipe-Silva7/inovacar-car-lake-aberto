import { useEffect, useRef, type ReactNode } from 'react';
import { Database, FileCode2, Layers3 } from 'lucide-react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { sql } from '@codemirror/lang-sql';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { formatNumber, json, type Partition, type RecordRow } from './data';

export function Screen({ title, description, action, children }: { title: string; description: string; action?: ReactNode; children: ReactNode }) {
  return <div className="screen"><header className="screen-head"><div><h1 className="screen-title">{title}</h1><p className="screen-description">{description}</p></div>{action}</header>{children}</div>;
}
export function Panel({ title, action, children, className = '' }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}><header className="panel-head"><h2 className="panel-title">{title}</h2>{action}</header>{children}</section>;
}
export function Tabs<T extends string>({ items, value, onChange }: { items: readonly T[]; value: T; onChange: (tab: T) => void }) {
  return <div className="tabs" aria-label="Abas">{items.map(item => <button key={item} aria-pressed={value === item} className={`tab ${value === item ? 'is-active' : ''}`} onClick={() => onChange(item)}>{item}</button>)}</div>;
}
export function Code({ value }: { value: unknown }) {
  return <pre className="code-block">{typeof value === 'string' ? value : json(value)}</pre>;
}
export function Stats({ items }: { items: [string, ReactNode][] }) {
  return <dl className="stats">{items.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>;
}
export function DataTable({ rows, columns, limit }: { rows: object[]; columns?: string[]; limit?: number }) {
  const keys = columns ?? Object.keys(rows[0] ?? {});
  return rows.length ? <div className="data-scroll"><table className="data-table"><thead><tr>{keys.map(key => <th key={key}>{key}</th>)}</tr></thead><tbody>{rows.slice(0, limit).map((row, index) => <tr key={index}>{keys.map(key => {
    const value = (row as RecordRow)[key];
    return <td key={key}>{value == null ? '—' : typeof value === 'object' ? (key === 'geometry' ? String((value as RecordRow).type) : json(value)) : typeof value === 'number' ? formatNumber(value) : String(value)}</td>;
  })}</tr>)}</tbody></table></div> : <div className="empty">Nenhum registro encontrado.</div>;
}

const sqlHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#a3e2bb', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: '#ecd2a5' },
  { tag: tags.number, color: '#afdbff' },
  { tag: [tags.comment, tags.lineComment], color: '#b3c8bc' },
]);
const editorTheme = EditorView.theme({
  '&': { backgroundColor: '#18372b', color: '#eff7f1', fontSize: '12px' },
  '.cm-content': { fontFamily: 'var(--mono)', padding: '13px 14px', lineHeight: '1.65', minHeight: '116px' },
  '.cm-scroller': { overflow: 'auto' }, '&.cm-focused': { outline: 'none' },
}, { dark: true });

export function SqlEditor({ value }: { value: string }) {
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  useEffect(() => {
    if (!mount.current) return;
    const editor = new EditorView({ state: EditorState.create({ extensions: [
      sql(), editorTheme, syntaxHighlighting(sqlHighlight), EditorState.readOnly.of(true),
      EditorView.contentAttributes.of({ 'aria-label': 'SQL gerado pelos filtros' }),
    ] }), parent: mount.current });
    view.current = editor;
    return () => { editor.destroy(); view.current = null; };
  }, []);
  useEffect(() => {
    const editor = view.current;
    editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
  }, [value]);
  return <div className="sql-editor"><div className="sql-caption"><span><FileCode2 size={13} /> consulta.sql</span><span>SQL gerado</span></div><div ref={mount} /></div>;
}

export function ParquetLayout({ partition, selected = ['codigo_car', 'municipio', 'area_ha'], compact = false }: { partition: Partition; selected?: string[]; compact?: boolean }) {
  return <div className={`parquet-layout ${compact ? 'compact' : ''}`}>
    <div className="parquet-caption"><span><Layers3 size={14} /> Row groups</span><span>{partition.grupos.length} grupos</span></div>
    {partition.grupos.map((group, index) => <div className="row-group" key={index}>
      <code>RG {String(index + 1).padStart(2, '0')}</code><div className="chunks">{group.colunas.map(column => {
        const read = selected.includes(column.nome) || (column.nome === 'area_ha' && !compact);
        return <span title={`${column.nome} · ${column.bytes_comprimidos} B comprimidos${read ? ' · projeção ou filtro' : ' · fora da consulta'}`} key={column.nome} className={read ? 'chunk picked' : 'chunk'} />;
      })}</div><span className="group-count">{group.registros} reg.</span></div>)}
    <div className="parquet-key"><span><i className="chunk picked" /> Projeção ou filtro</span><span><i className="chunk" /> Fora da consulta</span></div>
    <div className="parquet-meta"><Database size={13} /> Metadados no rodapé · WKB · bbox</div>
    <p className="micro">Estrutura baseada no arquivo. Destaques representam as colunas da consulta, sem rastrear leituras físicas.</p>
  </div>;
}
