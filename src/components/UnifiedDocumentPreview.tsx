/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { Check, Copy, ImageOff, Terminal } from 'lucide-react';
import type { ProductType } from '../types';
import {
  parseDocument,
  type DocumentBlock,
  type DocumentModel,
  type InlineNode,
  type ListItemNode,
} from '../lib/documentIr';

interface UnifiedDocumentPreviewProps {
  markdown: string;
  productType?: ProductType;
  fallbackTitle?: string;
  onCopyPrompt?: (promptText: string, label?: string) => void;
  className?: string;
}

function renderInlines(inlines: InlineNode[], keyPrefix: string): React.ReactNode[] {
  return inlines.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <React.Fragment key={key}>{node.value}</React.Fragment>;
      case 'strong':
        return (
          <strong key={key} className="font-bold text-[var(--text)]">
            {renderInlines(node.children, key)}
          </strong>
        );
      case 'emphasis':
        return (
          <em key={key} className="italic">
            {renderInlines(node.children, key)}
          </em>
        );
      case 'delete':
        return (
          <del key={key} className="line-through text-[var(--text3)]">
            {renderInlines(node.children, key)}
          </del>
        );
      case 'inlineCode':
        return (
          <code
            key={key}
            className="px-1.5 py-0.5 mx-0.5 rounded bg-[var(--surface2)] border border-[var(--border)] font-mono text-[0.85em] text-[var(--accent2)] break-words"
          >
            {node.value}
          </code>
        );
      case 'break':
        return <br key={key} />;
      case 'link':
        if (!node.safe) {
          return <span key={key}>{renderInlines(node.children, key)}</span>;
        }
        return (
          <a
            key={key}
            href={node.url}
            target={node.url.startsWith('#') ? undefined : '_blank'}
            rel={node.url.startsWith('#') ? undefined : 'noopener noreferrer'}
            className="text-[var(--accent)] underline decoration-[var(--accent)]/40 hover:decoration-[var(--accent)] break-words"
          >
            {renderInlines(node.children, key)}
          </a>
        );
      case 'image':
        if (!node.safe) {
          return (
            <span key={key} className="inline-block text-xs italic text-[var(--text3)]">
              [Ilustrasi: {node.alt}]
            </span>
          );
        }
        return (
          <img
            key={key}
            src={node.url}
            alt={node.alt}
            title={node.title}
            className="inline-block max-h-12 rounded border border-[var(--border)] align-middle"
          />
        );
    }
  });
}

const SafeFigureImage: React.FC<{
  url: string;
  alt: string;
  title?: string;
  safe: boolean;
}> = ({ url, alt, title, safe }) => {
  const [failed, setFailed] = useState(false);

  if (!safe || failed || !url) {
    return (
      <figure className="my-4 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface2)] px-4 py-3 flex items-center gap-2.5 text-xs text-[var(--text3)]">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>Ilustrasi tidak tersedia: {alt || 'Gambar'}</span>
      </figure>
    );
  }

  return (
    <figure className="my-5 flex flex-col items-center gap-2">
      <img
        src={url}
        alt={alt}
        title={title}
        onError={() => setFailed(true)}
        className="max-w-full max-h-[380px] object-contain rounded-xl border border-[var(--border)] shadow-sm"
      />
      {(title || alt) && (
        <figcaption className="text-[11px] text-[var(--text3)] italic text-center">
          {title || alt}
        </figcaption>
      )}
    </figure>
  );
};

const CodeOrPromptBlock: React.FC<{
  block: Extract<DocumentBlock, { type: 'code' }>;
  onCopyPrompt?: (promptText: string, label?: string) => void;
}> = ({ block, onCopyPrompt }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(block.value);
      setCopied(true);
      onCopyPrompt?.(block.value, block.promptTitle);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopyPrompt?.(block.value, block.promptTitle);
    }
  };

  return (
    <div className="my-4 rounded-xl border border-[var(--border)] bg-[var(--surface2)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--border)] bg-[var(--surface3)]">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span className="text-[11px] font-bold text-[var(--text)] truncate">
            {block.isPromptBlock ? block.promptTitle || 'Prompt Siap Salin' : block.lang.toUpperCase()}
          </span>
          {block.variables && block.variables.length > 0 && (
            <span className="text-[10px] font-mono text-[var(--text3)] truncate">
              Variabel: {block.variables.join(', ')}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--accent3)] text-[11px] font-semibold text-[var(--text)] transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Tersalin' : block.isPromptBlock ? 'Salin Prompt' : 'Salin'}</span>
        </button>
      </div>
      <pre className="p-4 text-xs font-mono text-[var(--text)] whitespace-pre-wrap break-words leading-relaxed overflow-x-auto">
        <code>{block.value}</code>
      </pre>
    </div>
  );
};

function renderListItem(
  item: ListItemNode,
  keyPrefix: string,
  ordered: boolean,
  indexNumber: number,
  onCopyPrompt?: (promptText: string, label?: string) => void
): React.ReactNode {
  const isTask = item.checked !== null;

  return (
    <li key={keyPrefix} className="flex items-start gap-2.5 leading-relaxed text-[var(--text)]">
      {isTask ? (
        <span
          aria-checked={Boolean(item.checked)}
          role="checkbox"
          className={`mt-1 w-4 h-4 rounded-[3px] border shrink-0 inline-flex items-center justify-center ${
            item.checked
              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
              : 'bg-[var(--surface)] border-[var(--text3)]'
          }`}
        >
          {item.checked && <Check className="w-3 h-3 stroke-[3]" />}
        </span>
      ) : (
        <span className="shrink-0 select-none font-semibold text-[var(--accent)] min-w-[1.25rem] text-right">
          {ordered ? `${indexNumber}.` : '•'}
        </span>
      )}
      <div className="flex-1 min-w-0 space-y-2">
        {item.children.map((child, childIdx) =>
          renderBlock(child, `${keyPrefix}-c${childIdx}`, onCopyPrompt, true)
        )}
      </div>
    </li>
  );
}

function renderBlock(
  block: DocumentBlock,
  key: string,
  onCopyPrompt?: (promptText: string, label?: string) => void,
  compactParagraph = false
): React.ReactNode {
  switch (block.type) {
    case 'heading': {
      const baseClass = 'font-display font-bold text-[var(--text)] tracking-tight break-words';
      switch (block.depth) {
        case 1:
          return (
            <h1 key={key} id={block.id} className={`${baseClass} text-2xl sm:text-3xl pb-2 border-b border-[var(--border)] mt-2 mb-4`}>
              {renderInlines(block.inlines, key)}
            </h1>
          );
        case 2:
          return (
            <h2 key={key} id={block.id} className={`${baseClass} text-xl mt-6 mb-2.5 pt-2 border-t border-[var(--border)]/60`}>
              {renderInlines(block.inlines, key)}
            </h2>
          );
        case 3:
          return (
            <h3 key={key} id={block.id} className={`${baseClass} text-base sm:text-lg mt-4 mb-1.5 text-[var(--accent2)]`}>
              {renderInlines(block.inlines, key)}
            </h3>
          );
        case 4:
          return (
            <h4 key={key} id={block.id} className="font-sans font-bold text-sm mt-3 mb-1 text-[var(--text)]">
              {renderInlines(block.inlines, key)}
            </h4>
          );
        default:
          return (
            <h5 key={key} id={block.id} className="font-sans font-bold text-xs uppercase tracking-wider mt-3 mb-1 text-[var(--text2)]">
              {renderInlines(block.inlines, key)}
            </h5>
          );
      }
    }

    case 'paragraph':
      return (
        <p
          key={key}
          className={`text-sm text-[var(--text)] leading-relaxed break-words ${
            compactParagraph ? 'my-0' : 'my-2.5'
          }`}
        >
          {renderInlines(block.inlines, key)}
        </p>
      );

    case 'list': {
      const ListTag = block.ordered ? 'ol' : 'ul';
      return (
        <ListTag
          key={key}
          className={`${compactParagraph ? 'my-1.5 pl-2' : 'my-3'} space-y-2 list-none`}
        >
          {block.items.map((item, idx) =>
            renderListItem(
              item,
              `${key}-li${idx}`,
              block.ordered,
              block.start + idx,
              onCopyPrompt
            )
          )}
        </ListTag>
      );
    }

    case 'table':
      return (
        <div key={key} className="my-4 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
            <thead>
              <tr className="bg-[var(--surface2)] border-b border-[var(--border)]">
                {block.headers.map((cell, colIdx) => (
                  <th
                    key={`${key}-h${colIdx}`}
                    className={`px-3.5 py-2.5 font-bold text-[var(--text)] border-r last:border-r-0 border-[var(--border)] align-top ${
                      block.align[colIdx] === 'center'
                        ? 'text-center'
                        : block.align[colIdx] === 'right'
                        ? 'text-right'
                        : 'text-left'
                    }`}
                  >
                    {renderInlines(cell, `${key}-h${colIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rowIdx) => (
                <tr
                  key={`${key}-r${rowIdx}`}
                  className="border-b last:border-b-0 border-[var(--border)] odd:bg-[var(--surface)] even:bg-[var(--surface2)]/40"
                >
                  {row.map((cell, colIdx) => (
                    <td
                      key={`${key}-r${rowIdx}-c${colIdx}`}
                      className={`px-3.5 py-2.5 text-[var(--text)] border-r last:border-r-0 border-[var(--border)] align-top break-words ${
                        block.align[colIdx] === 'center'
                          ? 'text-center'
                          : block.align[colIdx] === 'right'
                          ? 'text-right'
                          : 'text-left'
                      }`}
                    >
                      {cell.length > 0 ? (
                        renderInlines(cell, `${key}-r${rowIdx}-c${colIdx}`)
                      ) : (
                        <span className="inline-block min-w-[3.5rem] border-b border-dotted border-[var(--border)] h-4" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-4 pl-4 pr-3 py-2.5 border-l-4 border-[var(--accent)] bg-[var(--accent3)]/40 rounded-r-xl space-y-2 text-[var(--text2)]"
        >
          {block.children.map((child, idx) =>
            renderBlock(child, `${key}-bq${idx}`, onCopyPrompt, true)
          )}
        </blockquote>
      );

    case 'code':
      return <CodeOrPromptBlock key={key} block={block} onCopyPrompt={onCopyPrompt} />;

    case 'image':
      return (
        <SafeFigureImage
          key={key}
          url={block.url}
          alt={block.alt}
          title={block.title}
          safe={block.safe}
        />
      );

    case 'answer_space':
      return (
        <div
          key={key}
          className="my-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface2)]/50 px-4 py-3 space-y-2.5"
        >
          {block.label && (
            <p className="text-xs font-semibold text-[var(--text2)]">{block.label}</p>
          )}
          <div className="space-y-4 pt-1">
            {Array.from({ length: Math.min(8, Math.max(1, block.lines)) }).map((_, lineIdx) => (
              <div
                key={`${key}-line${lineIdx}`}
                className="border-b border-[var(--text3)]/40 h-4"
              />
            ))}
          </div>
        </div>
      );

    case 'thematicBreak':
      return <hr key={key} className="my-6 border-t border-[var(--border)]" />;
  }
}

export const UnifiedDocumentPreview: React.FC<UnifiedDocumentPreviewProps> = ({
  markdown,
  productType,
  fallbackTitle,
  onCopyPrompt,
  className = '',
}) => {
  const model: DocumentModel = useMemo(
    () => parseDocument(markdown, { fallbackTitle, productType }),
    [markdown, fallbackTitle, productType]
  );

  if (model.blocks.length === 0) {
    return (
      <div className={`text-sm text-[var(--text3)] italic ${className}`}>
        Konten dokumen belum tersedia.
      </div>
    );
  }

  return (
    <div className={`space-y-1 text-[var(--text)] ${className}`}>
      {model.blocks.map((block, index) =>
        renderBlock(block, `doc-b${index}`, onCopyPrompt)
      )}
    </div>
  );
};
