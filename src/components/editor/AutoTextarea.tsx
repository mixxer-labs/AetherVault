import React, { useEffect, useLayoutEffect, useRef } from 'react';

/** Auto-sizing textarea that always fits wrapped lines cleanly on Desktop and Mobile */
export function AutoTextarea({
  inputRef,
  className = '',
  value,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  inputRef?: (el: HTMLTextAreaElement | null) => void;
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);

  const syncHeight = () => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useLayoutEffect(() => {
    syncHeight();
  }, [value]);

  useEffect(() => {
    const handleResize = () => syncHeight();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <textarea
      {...props}
      rows={1}
      value={value}
      ref={(el) => {
        localRef.current = el;
        inputRef?.(el);
      }}
      className={`overflow-hidden resize-none ${className}`}
    />
  );
}
