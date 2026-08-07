import React, { useEffect, useState } from 'react';
import { useStore } from '@/store';
import useChatActions from '@/hooks/useChatActions';

export const SelectionMenu = () => {
  const [selection, setSelection] = useState<{ text: string, x: number, y: number } | null>(null);
  const { focusChatInput } = useChatActions();

  useEffect(() => {
    const handleMouseUp = () => {
      setTimeout(() => {
        const activeSelection = window.getSelection();
        if (activeSelection && activeSelection.toString().trim().length > 0) {
          const range = activeSelection.getRangeAt(0);
          const rect = range.getBoundingClientRect();
          setSelection({
            text: activeSelection.toString().trim(),
            x: rect.left + rect.width / 2,
            y: rect.top - 10
          });
        } else {
          setSelection(null);
        }
      }, 10);
    };

    const handleMouseDown = (e: MouseEvent) => {
      // Don't close if clicking inside the menu
      if ((e.target as Element).closest('#selection-menu')) return;
      setSelection(null);
    };

    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('mousedown', handleMouseDown);

    return () => {
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, []);

  if (!selection) return null;

  const handleAction = (promptSuffix: string) => {
    if (!selection.text) return;
    
    const store = useStore.getState();
    // Add selected text as an attached file
    const currentFiles = store.attachedFiles || [];
    store.setAttachedFiles([
      ...currentFiles, 
      { name: "Seçili Metin", content: selection.text }
    ]);

    // Insert only the prompt suffix into chat input and trigger React's onChange
    if (store.chatInputRef && store.chatInputRef.current) {
      const textarea = store.chatInputRef.current;
      const nativeTextAreaValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      
      if (nativeTextAreaValueSetter) {
        nativeTextAreaValueSetter.call(textarea, promptSuffix);
      } else if (nativeInputValueSetter) {
        nativeInputValueSetter.call(textarea, promptSuffix);
      } else {
        textarea.value = promptSuffix;
      }

      focusChatInput();
      
      const event = new Event('input', { bubbles: true });
      textarea.dispatchEvent(event);
      
      setTimeout(() => {
        const form = textarea.closest('form');
        const submitBtn = form?.querySelector('button[type="submit"]') as HTMLButtonElement;
        if (submitBtn) {
          submitBtn.click();
        } else if (form) {
          form.requestSubmit();
        }
      }, 50);
    }
    
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <div
      id="selection-menu"
      className="fixed z-50 flex items-center gap-1 bg-accent/90 backdrop-blur-md border border-primary/20 shadow-xl rounded-lg p-1 animate-in fade-in zoom-in duration-200"
      style={{
        left: selection.x,
        top: selection.y,
        transform: 'translate(-50%, -100%)'
      }}
    >
      <button
        onClick={() => handleAction('Lütfen bu metni daha basit ve anlaşılır bir dille özetle/açıkla.')}
        className="px-3 py-1.5 text-xs font-medium text-primary hover:bg-background/50 rounded-md transition-colors"
      >
        Basitleştir
      </button>
      <div className="w-px h-4 bg-primary/20" />
      <button
        onClick={() => handleAction('Bu metni sadece çalışan bir kod bloğu olarak çıkar, açıklama yapma.')}
        className="px-3 py-1.5 text-xs font-medium text-primary hover:bg-background/50 rounded-md transition-colors"
      >
        Kod Olarak Çıkar
      </button>
      <div className="w-px h-4 bg-primary/20" />
      <button
        onClick={() => handleAction('Translate this text to English.')}
        className="px-3 py-1.5 text-xs font-medium text-primary hover:bg-background/50 rounded-md transition-colors"
      >
        İngilizceye Çevir
      </button>
    </div>
  );
};
