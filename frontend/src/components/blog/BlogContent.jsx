import React from 'react';

function Spans({ spans }) {
  return spans.map((span, idx) => {
    let content = span.text;
    if (span.underline) content = <u>{content}</u>;
    if (span.italic) content = <em>{content}</em>;
    if (span.bold) content = <strong className="font-semibold text-black">{content}</strong>;
    if (span.href) {
      const newTab = /^https?:/i.test(span.href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};
      content = (
        <a href={span.href} className="text-[#586c38] underline hover:text-[#2f3e10] transition-colors" {...newTab}>
          {content}
        </a>
      );
    }
    return <React.Fragment key={idx}>{content}</React.Fragment>;
  });
}

/** Body text of a blog article */
export default function BlogContent({ blocks }) {
  return blocks.map((block, idx) => {
    switch (block.type) {
      case 'heading':
        return (
          <h2
            key={idx}
            className="font-heading text-[2.4rem] md:text-[2.8rem] font-medium leading-[1.35] text-black pt-[15px] mb-[10px]"
          >
            <Spans spans={block.spans} />
          </h2>
        );
      case 'subheading':
        return (
          <h3
            key={idx}
            className="font-heading text-[2rem] md:text-[2.2rem] font-medium leading-[1.35] text-black pt-[8px] mb-[8px]"
          >
            <Spans spans={block.spans} />
          </h3>
        );
      case 'quote':
        return (
          <blockquote
            key={idx}
            className="border-l-4 border-[#586c38] pl-[20px] py-[10px] my-[25px] bg-[#f9f9eb] italic text-[1.7rem] leading-[1.8] text-black/90 font-serif whitespace-pre-line"
          >
            <Spans spans={block.spans} />
          </blockquote>
        );
      case 'bullets':
      case 'numbers': {
        const List = block.type === 'bullets' ? 'ul' : 'ol';
        return (
          <List
            key={idx}
            className={`m-0 pl-[26px] space-y-[8px] ${block.type === 'bullets' ? 'list-disc' : 'list-decimal'}`}
          >
            {block.items.map((item, itemIdx) => (
              <li key={itemIdx} className="whitespace-pre-line">
                <Spans spans={item} />
              </li>
            ))}
          </List>
        );
      }
      default:
        return (
          <p key={idx} className="m-0 whitespace-pre-line">
            <Spans spans={block.spans} />
          </p>
        );
    }
  });
}
