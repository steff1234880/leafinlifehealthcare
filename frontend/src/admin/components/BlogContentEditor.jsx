import React, { useEffect, useRef, useState } from 'react';
import { blocksToHtml, htmlToBlocks, toLinkHref } from '../../utils/blogContent';

// Tools with `state` are highlighted while the cursor is in text that has this formatting
const TOOLS = [
  [
    { label: 'Text', title: 'Normal text', command: 'formatBlock', value: 'p', state: true },
    { label: 'Heading', title: 'Section heading', command: 'formatBlock', value: 'h2', state: true },
    { label: 'Subheading', title: 'Smaller heading', command: 'formatBlock', value: 'h3', state: true },
    { label: 'Quote', title: 'Highlighted quote', command: 'formatBlock', value: 'blockquote', state: true },
  ],
  [
    { label: <b>B</b>, title: 'Bold', command: 'bold', state: true },
    { label: <i>I</i>, title: 'Italic', command: 'italic', state: true },
    { label: <u>U</u>, title: 'Underline', command: 'underline', state: true },
  ],
  [
    { label: '• List', title: 'Bulleted list', command: 'insertUnorderedList', state: true },
    { label: '1. List', title: 'Numbered list', command: 'insertOrderedList', state: true },
  ],
  [
    { label: 'Link', title: 'Add a link to the selected text', command: 'createLink' },
    { label: 'Unlink', title: 'Remove link', command: 'unlink' },
  ],
  [
    { label: '↶', title: 'Undo', command: 'undo' },
    { label: '↷', title: 'Redo', command: 'redo' },
  ],
];

const isActive = ({ command, value }) =>
  value
    ? document.queryCommandValue(command).toLowerCase() === value
    : document.queryCommandState(command);

/** Formatted text editor. Starts from `initialBlocks` and reports every change as blocks. */
export default function BlogContentEditor({ initialBlocks, onChange }) {
  const editorRef = useRef(null);
  const [activeTools, setActiveTools] = useState([]);

  // Only the starting text is set here; afterwards the browser manages the editor's content
  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    editorRef.current.innerHTML = blocksToHtml(initialBlocks) || '<p><br></p>';
  }, []);

  useEffect(() => {
    const showActiveTools = () => {
      if (!editorRef.current.contains(document.getSelection().anchorNode)) return;
      setActiveTools(
        TOOLS.flat()
          .filter((tool) => tool.state && isActive(tool))
          .map((tool) => tool.title)
      );
    };
    document.addEventListener('selectionchange', showActiveTools);
    return () => document.removeEventListener('selectionchange', showActiveTools);
  }, []);

  const runTool = ({ command, value }) => {
    const selection = document.getSelection();
    if (!editorRef.current.contains(selection.anchorNode)) editorRef.current.focus();

    if (command !== 'createLink') {
      document.execCommand(command, false, value);
      return;
    }
    if (selection.isCollapsed) {
      window.alert('First select the words that should become a link.');
      return;
    }
    const range = selection.getRangeAt(0);
    const answer = window.prompt('Link address (for example https://... or /collections/all)');
    if (!answer) return;
    const href = toLinkHref(answer);
    if (!href) {
      window.alert('That does not look like a valid link address.');
      return;
    }
    editorRef.current.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand('createLink', false, href);
  };

  // Pasted text keeps headings, lists, bold and links, but not another site's colours and fonts
  const handlePaste = (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    if (!html) {
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      return;
    }
    const blocks = htmlToBlocks(new DOMParser().parseFromString(html, 'text/html').body);
    const cleanHtml = blocksToHtml(blocks);
    // A few words are inserted into the current line instead of starting a new paragraph
    const isInline = blocks.length === 1 && blocks[0].type === 'paragraph';
    document.execCommand('insertHTML', false, isInline ? cleanHtml.slice('<p>'.length, -'</p>'.length) : cleanHtml);
  };

  return (
    <div className="border border-stone-300 rounded-lg overflow-hidden focus-within:border-[#586c38]">
      <div
        role="toolbar"
        aria-label="Text formatting"
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-2 py-1.5 bg-stone-50 border-b border-stone-200"
      >
        {TOOLS.map((group) => (
          <div key={group[0].title} className="flex items-center gap-1">
            {group.map((tool) => {
              const active = activeTools.includes(tool.title);
              return (
                <button
                  key={tool.title}
                  type="button"
                  title={tool.title}
                  aria-label={tool.title}
                  aria-pressed={tool.state ? active : undefined}
                  onMouseDown={(e) => e.preventDefault()} // keeps the text selected
                  onClick={() => runTool(tool)}
                  className={`h-7 min-w-[28px] px-2 text-xs rounded-md border cursor-pointer transition ${
                    active
                      ? 'bg-[#2f3e10] text-white border-[#2f3e10]'
                      : 'bg-white text-stone-700 border-stone-200 hover:bg-[#f9f9eb]'
                  }`}
                >
                  {tool.label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div
        ref={editorRef}
        className="blog-editor"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Blog content"
        onInput={() => onChange(htmlToBlocks(editorRef.current))}
        onPaste={handlePaste}
      />
    </div>
  );
}
