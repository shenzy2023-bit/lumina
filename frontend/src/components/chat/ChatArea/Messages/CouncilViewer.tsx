import React, { useState } from 'react';
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer';
import { ChevronDown, ChevronUp, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStore } from '@/store';

export const CouncilViewer = ({ content }: { content: string }) => {
  const isStreaming = useStore((state) => state.isStreaming);
  const parts = content.split('<council_');
  
  const members: {name: string, content: string}[] = [];
  let judge: {name: string, content: string} | null = null;
  let preamble = '';

  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (!part) continue;
    
    if (part.startsWith('member name="')) {
      const nameMatch = part.match(/^member name="([^"]+)">/);
      if (nameMatch) {
        const name = nameMatch[1];
        let text = part.substring(nameMatch[0].length);
        text = text.replace(/<\/council_member>\s*$/, '');
        members.push({ name, content: text });
      }
    } else if (part.startsWith('judge name="')) {
      const nameMatch = part.match(/^judge name="([^"]+)">/);
      if (nameMatch) {
        const name = nameMatch[1];
        let text = part.substring(nameMatch[0].length);
        text = text.replace(/<\/council_judge>\s*$/, '');
        judge = { name, content: text };
      }
    } else if (index === 0) {
      preamble = part; // In case there's any text before the first council tag
    }
  }

  const isJudgeActive = judge !== null;
  const [userExpanded, setUserExpanded] = useState(false);
  
  // Eğer stream devam ediyorsa veya yargıç henüz devreye girmediyse veya kullanıcı açıkça genişletmişse üyeleri göster
  const shouldShowMembers = (!isJudgeActive) || isStreaming || userExpanded;

  return (
    <div className="flex flex-col gap-4 w-full">
      {preamble.trim() && (
        <MarkdownRenderer>{preamble}</MarkdownRenderer>
      )}

      {members.length > 0 && (
        <div className="flex flex-col gap-3 mt-2">
          {isJudgeActive && !isStreaming && (
            <button 
              onClick={() => setUserExpanded(!userExpanded)}
              className="flex items-center gap-2 text-xs font-bold uppercase text-primary/70 bg-accent/30 p-2 rounded-lg border border-primary/10 hover:bg-accent/50 transition-colors w-fit"
            >
              <Users size={14} />
              {members.length} Üye Fikir Belirtti (Tıkla {shouldShowMembers ? 'Gizle' : 'Gör'})
              {shouldShowMembers ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}

          <div 
            className={cn(
              "grid transition-all duration-500",
              shouldShowMembers ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
            )}
          >
            <div className="overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 pb-1">
                {members.map((m, idx) => (
                  <div key={idx} className="flex-1 flex flex-col gap-2 p-4 rounded-xl border border-primary/20 bg-accent/20 relative">
                    <div className="absolute -top-3 left-4 bg-background px-2 text-[10px] text-primary uppercase font-bold border border-primary/20 rounded-md shadow-sm">
                      🗣️ Üye: {m.name}
                    </div>
                    <div className="max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                      <MarkdownRenderer>{m.content}</MarkdownRenderer>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {judge && (
        <div className="flex flex-col gap-2 mt-2 pt-4 border-t border-primary/10">
          <div className="text-xs font-bold uppercase text-primary mb-2 flex items-center gap-2">
            <span className="bg-primary text-primaryAccent px-2 py-1 rounded-md">⚖️ Yargıç</span> 
            <span>{judge.name} Kararı:</span>
          </div>
          <div className="text-md rounded-lg font-geist text-secondary prose-p:my-2">
            <MarkdownRenderer>{judge.content}</MarkdownRenderer>
          </div>
        </div>
      )}
    </div>
  );
}
