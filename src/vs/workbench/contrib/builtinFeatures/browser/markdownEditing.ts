import { ICodeEditor } from '../../../../editor/browser/editorBrowser.js';
import { EditorOption } from '../../../../editor/common/config/editorOptions.js';
import { Range } from '../../../../editor/common/core/range.js';
import { Selection } from '../../../../editor/common/core/selection.js';
import { lexer, Parser, Tokens, walkTokens } from '../../../../base/common/marked/marked.js';

import { createMarkdownSlugger, plainMarkdownHeading } from '../../markdown/browser/markedGfmHeadingIdPlugin.js';

export type MarkdownEdit = 'bold' | 'italic' | 'list' | 'task' | 'toc';

const tocStart = '<!-- sidex-toc:start -->';
const tocEnd = '<!-- sidex-toc:end -->';

export function markdownToc(markdown: string, eol: string): string {
	const links: string[] = [];
	const slugger = createMarkdownSlugger();
	const parser = new Parser();
	walkTokens(lexer(markdown), token => {
		if (token.type !== 'heading') {
			return;
		}
		const { depth, tokens } = token as Tokens.Heading;
		const caption = plainMarkdownHeading(parser, tokens);
		const slug = slugger(caption);
		if (slug) {
			const label = caption.replace(/[\\[\]]/g, '\\$&');
			links.push(`${'  '.repeat(depth - 1)}- [${label}](#${encodeURIComponent(slug)})`);
		}
	});
	const body = links.length ? ['', ...links, ''] : [];
	return [tocStart, ...body, tocEnd].join(eol);
}

export function editMarkdown(editor: ICodeEditor, operation: MarkdownEdit): void {
	const model = editor.getModel();
	const selection = editor.getSelection();
	if (!model || !selection || model.getLanguageId() !== 'markdown' || editor.getOption(EditorOption.readOnly)) {
		return;
	}
	if (operation === 'bold' || operation === 'italic') {
		const marker = operation === 'bold' ? '**' : '*';
		const text = model.getValueInRange(selection);
		const leading = /^\*+/.exec(text)?.[0].length ?? 0;
		const trailing = /\*+$/.exec(text)?.[0].length ?? 0;
		const wrapped = text.length > leading + trailing && (operation === 'bold'
			? leading >= 2 && trailing >= 2
			: leading % 2 === 1 && trailing % 2 === 1);
		editor.pushUndoStop();
		editor.executeEdits('sidex.markdown', [{
			range: selection, text: wrapped ? text.slice(marker.length, -marker.length) : marker + text + marker
		}], edits => {
			if (!selection.isEmpty()) {
				return [Selection.fromRange(edits[0].range)];
			}
			const column = selection.startColumn + marker.length;
			return [new Selection(selection.startLineNumber, column, selection.startLineNumber, column)];
		});
		editor.pushUndoStop();
		return;
	}
	if (operation === 'toc') {
		const value = model.getValue();
		const start = value.indexOf(tocStart);
		const end = value.indexOf(tocEnd);
		const empty = start === -1 && end === -1;
		if (!empty && (start > end || start < 0 || end < 0 ||
			start !== value.lastIndexOf(tocStart) || end !== value.lastIndexOf(tocEnd) ||
			!hasTocMarkers(value))) {
			return;
		}
		const toc = markdownToc(value, model.getEOL());
		if (empty) {
			const line = selection.startLineNumber;
			editor.pushUndoStop();
			editor.executeEdits('sidex.markdown', [{ range: new Range(line, 1, line, 1), text: toc + model.getEOL().repeat(2) }]);
		} else {
			const from = model.getPositionAt(start);
			const to = model.getPositionAt(end + tocEnd.length);
			editor.pushUndoStop();
			editor.executeEdits('sidex.markdown', [{ range: Range.fromPositions(from, to), text: toc }]);
		}
		editor.pushUndoStop();
		return;
	}
	const edits = [];
	const endLine = selection.endLineNumber - (selection.endColumn === 1 && selection.endLineNumber > selection.startLineNumber ? 1 : 0);
	for (let line = selection.startLineNumber; line <= endLine; line++) {
		const original = model.getLineContent(line);
		const [, indent, content] = /^(\s*)(.*)$/.exec(original)!;
		const item = /^([-+*]|\d+[.)])\s+(.*)$/.exec(content);
		const task = item && /^\[([ xX])\]\s+(.*)$/.exec(item[2]);
		const text = operation === 'list'
			? item ? item[2] : `- ${content}`
			: `${item?.[1] ?? '-'} [${task?.[1] === ' ' ? 'x' : ' '}] ${task?.[2] ?? item?.[2] ?? content}`;
		edits.push({ range: new Range(line, 1, line, model.getLineMaxColumn(line)), text: indent + text });
	}
	editor.pushUndoStop();
	editor.executeEdits('sidex.markdown', edits);
	editor.pushUndoStop();
}

function hasTocMarkers(value: string): boolean {
	const tokens = lexer(value);
	const start = tokens.findIndex(token => token.type === 'html' && token.raw.trim() === tocStart);
	const end = tokens.findIndex(token => token.type === 'html' && token.raw.trim() === tocEnd);
	return start >= 0 && end > start && tokens.slice(start + 1, end).every(token => token.type === 'list' || token.type === 'space');
}
