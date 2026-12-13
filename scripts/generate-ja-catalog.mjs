// Run from the repository root with Node 22+ and the pinned Microsoft's main.i18n.json.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findNlsCalls } from './vite-plugin-nls.ts';

const upstreamPath = process.argv[2];
if (!upstreamPath) {
	throw new Error('Usage: node --experimental-strip-types scripts/generate-ja-catalog.mjs path/to/main.i18n.json');
}
const upstream = JSON.parse(readFileSync(upstreamPath, 'utf8').replace(/^\uFEFF/, '')).contents;
const overrides = JSON.parse(readFileSync('scripts/nls-ja-overrides.json', 'utf8'));
const srcDir = path.resolve('src');
const baseline = 'ce6ab2d6';
const changed = new Set(execFileSync('git', ['diff', '--name-only', '-z', baseline, '--', 'src/vs'], {
	encoding: 'utf8'
}).split('\0'));

function messagesIn(code, file) {
	const keys = new Map();
	for (const { entry } of findNlsCalls(code, file, srcDir)) {
		const texts = keys.get(entry.key) ?? new Set();
		texts.add(entry.msg);
		keys.set(entry.key, texts);
	}
	return keys;
}

function placeholders(value) {
	return [...new Set(value.match(/\{\d+\}/g))].sort().join(',');
}

const messages = Object.create(null);
let officialCount = 0;
let localCount = 0;
for (const file of readdirSync('src/vs', { recursive: true }).sort()) {
	const module = 'vs/' + file.slice(0, -3).split(path.sep).join('/');
	if (!file.endsWith('.ts') || (!upstream[module] && !overrides[module])) {
		continue;
	}
	const repoPath = 'src/vs/' + file.split(path.sep).join('/');
	const absolutePath = path.resolve(repoPath);
	const current = messagesIn(readFileSync(absolutePath, 'utf8'), absolutePath);
	let original = current;
	if (changed.has(repoPath)) {
		try {
			const code = execFileSync('git', ['show', `${baseline}:${repoPath}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
			original = messagesIn(code, absolutePath);
		} catch {
			original = new Map();
		}
	}

	const translated = Object.create(null);
	for (const [key, texts] of current) {
		if (texts.size !== 1) {
			continue;
		}
		const [english] = texts;
		const override = Object.hasOwn(overrides[module] ?? {}, key) ? overrides[module][key] : undefined;
		if (override?.[0] === english) {
			translated[key] = override;
			localCount++;
			continue;
		}
		if (!Object.hasOwn(upstream[module] ?? {}, key) || original.get(key)?.size !== 1 || !original.get(key).has(english)) {
			continue;
		}
		const japanese = upstream[module][key];
		if (typeof japanese === 'string' && japanese.length > 0 &&
			japanese !== english && placeholders(japanese) === placeholders(english)) {
			translated[key] = [english, japanese];
			officialCount++;
		}
	}
	if (Object.keys(translated).length) {
		messages[module] = translated;
	}
}

// Native menu titles use stable Tauri IDs. Reuse an upstream message only
// when every module with that menu key has the same translated label.
const upstreamMenuKeys = {
	file_menu: 'mFile', edit_menu: 'mEdit', selection_menu: 'mSelection', view_menu: 'mView',
	go_menu: 'mGoto', run_menu: 'mRun', terminal_menu: 'mTerminal', window_menu: 'mWindow', help_menu: 'mHelp',
	new_window: 'miNewWindow', open_file: 'miOpenFile', open_folder: 'miOpenFolder', open_recent: 'miOpenRecent',
	save: 'miSave', save_as: 'miSaveAs', save_all: 'miSaveAll', close_editor: 'miCloseEditor', close_window: 'miCloseWindow',
	undo: 'miUndo', redo: 'miRedo', cut: 'miCut', copy: 'miCopy', paste: 'miPaste', select_all: 'miSelectAll',
	find: 'miFind', replace: 'miReplace', find_in_files: 'miFindInFiles', replace_in_files: 'miReplaceInFiles',
	command_palette: 'miCommandPalette', toggle_fullscreen: 'miToggleFullScreen',
	zoom_in: 'miZoomIn', zoom_out: 'miZoomOut', reset_zoom: 'miZoomReset',
	back: 'miBack', forward: 'miForward', go_to_file: 'miGotoFile', go_to_symbol: 'miGotoSymbolInWorkspace',
	go_to_line: 'miGotoLine', go_to_definition: 'miGotoDefinition',
	start_debugging: 'miStartDebugging', run_without_debugging: 'miRunWithoutDebugging',
	stop_debugging: 'miStopDebugging', restart_debugging: 'miRestartDebugging', toggle_breakpoint: 'miToggleBreakpoint',
	new_terminal: 'miNewTerminal', split_terminal: 'miSplitTerminal', run_task: 'miRunTask', run_build_task: 'miRunBuildTask',
	welcome: 'miWelcome', documentation: 'miDocumentation', release_notes: 'miReleaseNotes',
	keyboard_shortcuts: 'miKeyboardShortcuts', report_issue: 'miReportIssue'
};
const menu = {
	new_file: '新しいファイル', new_window: '新しいウィンドウ', open_file: 'ファイルを開く…',
	open_folder: 'フォルダーを開く…', open_recent: '最近使用した項目を開く', save: '保存',
	save_as: '名前を付けて保存…', save_all: 'すべて保存', close_editor: 'エディターを閉じる', close_window: 'ウィンドウを閉じる',
	undo: '元に戻す', redo: 'やり直し', cut: '切り取り', copy: 'コピー', paste: '貼り付け', select_all: 'すべて選択',
	find: '検索', replace: '置換', find_in_files: 'ファイル内を検索', replace_in_files: 'ファイル内を置換',
	expand_selection: '選択範囲を拡大', shrink_selection: '選択範囲を縮小',
	copy_line_up: '行を上にコピー', copy_line_down: '行を下にコピー', move_line_up: '行を上に移動', move_line_down: '行を下に移動',
	add_cursor_above: '上にカーソルを追加', add_cursor_below: '下にカーソルを追加', select_all_occurrences: '出現箇所をすべて選択',
	command_palette: 'コマンド パレット…', open_view: 'ビューを開く…', explorer: 'エクスプローラー', search: '検索',
	source_control: 'ソース管理', debug: '実行とデバッグ', extensions: '内蔵機能', problems: '問題', output: '出力',
	terminal: 'ターミナル', debug_console: 'デバッグ コンソール', toggle_fullscreen: '全画面表示を切り替える',
	zoom_in: '拡大', zoom_out: '縮小', reset_zoom: 'ズームをリセット',
	back: '戻る', forward: '進む', go_to_file: 'ファイルに移動…', go_to_symbol: 'ワークスペース内のシンボルに移動…',
	go_to_line: '行または列に移動…', go_to_definition: '定義へ移動', go_to_references: '参照へ移動',
	start_debugging: 'デバッグの開始', run_without_debugging: 'デバッグなしで実行',
	stop_debugging: 'デバッグの停止', restart_debugging: 'デバッグの再起動', toggle_breakpoint: 'ブレークポイントの切り替え',
	new_terminal: '新しいターミナル', split_terminal: 'ターミナルの分割', run_task: 'タスクの実行…', run_build_task: 'ビルド タスクの実行…',
	minimize: '最小化', maximize: '拡大', welcome: 'ようこそ', documentation: 'ドキュメント', release_notes: 'リリース ノート',
	keyboard_shortcuts: 'キーボード ショートカット リファレンス', report_issue: '問題を報告',
	about: 'SideX について', settings: '設定…', display_language: '表示言語を構成する…',
	services: 'サービス', hide: 'SideX を隠す', hide_others: 'ほかを隠す', show_all: 'すべてを表示', quit: 'SideX を終了'
};
for (const [id, key] of Object.entries(upstreamMenuKeys)) {
	const candidates = new Set(Object.values(upstream).flatMap(group =>
		Object.hasOwn(group, key) ? [group[key]] : []
	));
	if (candidates.size === 1) {
		const [value] = candidates;
		menu[id] = value.replace(/\(&&[A-Za-z]\)/g, '').replace(/&&/g, '').replace(/\.\.\.$/, '…');
	}
}
writeFileSync('public/nls/ja.json', JSON.stringify({ messages, menu }) + '\n');
console.log(`Japanese catalog: ${officialCount} upstream workbench messages, ${localCount} SideX overrides, ${Object.keys(menu).length} native menu labels.`);
