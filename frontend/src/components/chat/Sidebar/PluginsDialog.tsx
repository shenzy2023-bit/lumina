'use client'
import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import Icon from '@/components/ui/icon'
import { useStore } from '@/store'
import { 
  Bot, 
  Sparkles, 
  SpellCheck, 
  BrainCircuit, 
  Youtube, 
  FileText, 
  TerminalSquare, 
  Code2, 
  BarChart3, 
  ShieldCheck,
  Database,
  BookOpen,
  GitBranch,
  Network,
  Sigma,
  FileDown,
  History
} from 'lucide-react'
import { COUNCIL_ROLES } from '@/lib/councilRoles'
import AgentRunsPanel from '@/components/chat/ChatArea/Messages/AgentRunsPanel'
import { supabase } from '@/lib/supabase'


export default function PluginsDialog() {
  const [open, setOpen] = useState(false)
  const [showRuns, setShowRuns] = useState(false)
  const [authHeaders, setAuthHeaders] = useState<Record<string, string>>({})
  
  const { 
    isFastMode, setIsFastMode,
    isWebSearch, setIsWebSearch,
    isImageMode, setIsImageMode,
    isHumanizer, setIsHumanizer,
    isDeepResearch, setIsDeepResearch,
    isPromptEnhancer, setIsPromptEnhancer,
    isGrammarChecker, setIsGrammarChecker,
    isReasoning, setIsReasoning,
    isCouncilMode, setIsCouncilMode,
    isAutopilot, setIsAutopilot,
    councilMembers, setCouncilMembers,
    judgeModel, setJudgeModel,
    agents
  } = useStore()

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <div className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-primary/15 bg-accent p-3 uppercase hover:bg-accent/80 transition-colors">
          <p className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-primary">
            <Icon type="plug" size="xxs" /> PLUGINS
          </p>
        </div>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[500px] bg-primaryAccent text-primary">
        <DialogHeader>
          <DialogTitle>Eklentiler (Plugins)</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-6 py-4">
          
          {/* MANUEL EKLENTİLER */}
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground border-b border-primary/15 pb-2">Manuel Kontrol</h3>
            
            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Icon type="zap" size="xs" /> Hızlı Mod</span>
                <span className="text-xs text-muted-foreground mt-1">Kısa ve öz cevap verir.</span>
              </div>
              <Button variant={isFastMode ? "default" : "outline"} size="sm" onClick={() => setIsFastMode(!isFastMode)} className={isFastMode ? "bg-primary text-primaryAccent" : ""}>
                {isFastMode ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Icon type="globe" size="xs" /> İnternette Ara</span>
                <span className="text-xs text-muted-foreground mt-1">Güncel web verisiyle cevaplar.</span>
              </div>
              <Button variant={isWebSearch ? "default" : "outline"} size="sm" onClick={() => setIsWebSearch(!isWebSearch)} className={isWebSearch ? "bg-primary text-primaryAccent" : ""}>
                {isWebSearch ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Icon type="image" size="xs" /> Görüntü Üret</span>
                <span className="text-xs text-muted-foreground mt-1">Metni görsele dönüştürür.</span>
              </div>
              <Button variant={isImageMode ? "default" : "outline"} size="sm" onClick={() => setIsImageMode(!isImageMode)} className={isImageMode ? "bg-primary text-primaryAccent" : ""}>
                {isImageMode ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Bot size={16} /> Humanizer</span>
                <span className="text-xs text-muted-foreground mt-1">Yapay zeka kalıplarını temizleyip doğal metin üretir.</span>
              </div>
              <Button variant={isHumanizer ? "default" : "outline"} size="sm" onClick={() => setIsHumanizer(!isHumanizer)} className={isHumanizer ? "bg-primary text-primaryAccent" : ""}>
                {isHumanizer ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Bot size={16} /> Luminauto (Otonom Ajan)</span>
                <span className="text-xs text-muted-foreground mt-1">Hedefi planlar, araçları (web, hesap, kod, zaman) otomatik çağırır ve adım adım çözer.</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={async () => {
                    const { data: { session } } = await supabase.auth.getSession()
                    const token = session?.access_token || useStore.getState().authToken
                    const headers: Record<string, string> = {}
                    if (token) headers.Authorization = `Bearer ${token}`
                    setAuthHeaders(headers)
                    setShowRuns(true)
                  }}
                  className="flex items-center gap-1 text-xs"
                  title="Ajan Çalışma Geçmişi"
                >
                  <History size={14} />
                  <span>Geçmiş</span>
                </Button>
                <Button variant={isAutopilot ? "default" : "outline"} size="sm" onClick={() => setIsAutopilot(!isAutopilot)} className={isAutopilot ? "bg-primary text-primaryAccent" : ""}>
                  {isAutopilot ? 'Açık' : 'Kapalı'}
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><BookOpen size={16} /> Derin Araştırmacı (Deep Research)</span>
                <span className="text-xs text-muted-foreground mt-1">Web siteleri ve PDF dökümanlarını tarayıp Yönetici Özet Dosyası ve insanlaştırılmış rapor üretir.</span>
              </div>
              <Button variant={isDeepResearch ? "default" : "outline"} size="sm" onClick={() => setIsDeepResearch(!isDeepResearch)} className={isDeepResearch ? "bg-primary text-primaryAccent" : ""}>
                {isDeepResearch ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Sparkles size={16} /> Prompt Enhancer</span>
                <span className="text-xs text-muted-foreground mt-1">Kısa istemleri zenginleştirip modele iletir.</span>
              </div>
              <Button variant={isPromptEnhancer ? "default" : "outline"} size="sm" onClick={() => setIsPromptEnhancer(!isPromptEnhancer)} className={isPromptEnhancer ? "bg-primary text-primaryAccent" : ""}>
                {isPromptEnhancer ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><SpellCheck size={16} /> Gramer Düzeltici</span>
                <span className="text-xs text-muted-foreground mt-1">İçeriği bozmadan sadece imla ve anlatımı düzeltir.</span>
              </div>
              <Button variant={isGrammarChecker ? "default" : "outline"} size="sm" onClick={() => setIsGrammarChecker(!isGrammarChecker)} className={isGrammarChecker ? "bg-primary text-primaryAccent" : ""}>
                {isGrammarChecker ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
              <div className="flex flex-col">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><BrainCircuit size={16} /> Derin Düşünme (CoT)</span>
                <span className="text-xs text-muted-foreground mt-1">Modeli adım adım düşünmeye zorlar. Doğruluğu artırır.</span>
              </div>
              <Button variant={isReasoning ? "default" : "outline"} size="sm" onClick={() => setIsReasoning(!isReasoning)} className={isReasoning ? "bg-primary text-primaryAccent" : ""}>
                {isReasoning ? 'Açık' : 'Kapalı'}
              </Button>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/15 bg-accent p-3">
                <div className="flex flex-col">
                  <span className="flex items-center gap-2 text-sm font-medium text-primary"><Icon type="users" size="xs" /> Konsey Modu (MoA)</span>
                  <span className="text-xs text-muted-foreground mt-1">Soruyu birden fazla modele sorar ve Yargıç (GPT-4o/Llama-70b) sentezler.</span>
                </div>
                <Button variant={isCouncilMode ? "default" : "outline"} size="sm" onClick={() => setIsCouncilMode(!isCouncilMode)} className={isCouncilMode ? "bg-primary text-primaryAccent" : ""}>
                  {isCouncilMode ? 'Açık' : 'Kapalı'}
                </Button>
              </div>
              
              {isCouncilMode && (
                <div className="flex flex-col gap-4 rounded-xl border border-primary/15 bg-accent/30 p-4 mt-1 ml-4 border-l-2 border-l-primary/40 animate-in fade-in slide-in-from-top-2">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Konsey Üyeleri (Roller)</span>
                    <div className="flex flex-col gap-3 max-h-[220px] overflow-y-auto custom-scrollbar pr-2 mt-1">
                      {Object.entries(COUNCIL_ROLES).map(([roleId, roleConfig]) => {
                        const currentModel = councilMembers.find(cm => cm.roleId === roleId)?.model || '';
                        return (
                          <div key={roleId} className="flex flex-col gap-1">
                            <span className="text-[11px] font-medium text-muted-foreground">{roleConfig.name}</span>
                            <select 
                              value={currentModel} 
                              onChange={(e) => {
                                const newModel = e.target.value;
                                const filtered = councilMembers.filter(cm => cm.roleId !== roleId);
                                if (newModel) {
                                  setCouncilMembers([...filtered, { roleId, model: newModel }]);
                                } else {
                                  setCouncilMembers(filtered);
                                }
                              }}
                              className="bg-background border border-primary/20 text-xs rounded-lg p-2 text-primary focus:outline-none focus:border-primary/50 cursor-pointer"
                            >
                              <option value="">-- Model Seçin --</option>
                              {agents.map(a => (
                                <option key={`${roleId}-${a.id}`} value={a.id}>{a.name}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  
                  <div className="flex flex-col gap-2 pt-3 border-t border-primary/15">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Yargıç (Sentez) Modeli</span>
                    <select 
                      value={judgeModel || ''} 
                      onChange={(e) => setJudgeModel(e.target.value)}
                      className="bg-background border border-primary/20 text-xs rounded-lg p-2.5 text-primary focus:outline-none focus:border-primary/50 cursor-pointer"
                    >
                      <option value="">-- Yargıç Seçin --</option>
                      {agents.map(a => (
                        <option key={`judge-${a.id}`} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>


          </div>

          {/* OTO-TETİKLENEN EKLENTİLER */}
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground border-b border-primary/15 pb-2">Oto-Tetiklenenler</h3>
            
            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Youtube size={16} /> YouTube Özetleyici</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Mesajda YouTube linki algılandığında altyazıyı çekip özetler.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><FileText size={16} /> Belge / PDF Okuyucu</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">PDF eklendiğinde devreye girer, dosyayı okuyup analiz eder.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><TerminalSquare size={16} /> Kod Çalıştırıcı</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Model Python kodu yazdığında, kodu izole ortamda çalıştırıp çıktısını verir.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Code2 size={16} /> Kod İnceleyici</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Mesajınızda kod bloğu ve &quot;incele/hata bul&quot; varsa otomatik devreye girer.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><BarChart3 size={16} /> Veri Görselleştirici</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Veri sağlandığında grafiğe dönüştürülmesini isterseniz tetiklenir.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><ShieldCheck size={16} /> Kaynak Doğrulama</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">&quot;Doğrula&quot; (fact-check) dediğinizde web araştırmasıyla bilginin teyidini yapar.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Database size={16} /> Akıllı Bellek (Mem0)</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Tüm sohbetlerde bağlamı kalıcı olarak hatırlar ve otomatik tetiklenir.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><GitBranch size={16} /> GitHub Repo Gezgini</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Mesajda GitHub linki olduğunda repo README ve kod içeriğini otomatik çeker.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Network size={16} /> Canlı Şema Çizici (Mermaid)</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Mimari veya akış diyagramlarını anında yakınlaştırılabilir SVG olarak çizer.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><Sigma size={16} /> KaTeX Matematik Motoru</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Matematiksel ve fiziksel formülleri akademik LaTeX kalitesinde görselleştirir.</span>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-accent/50 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium text-primary"><FileDown size={16} /> Doküman & PDF Dışa Aktarıcı</span>
                <span className="text-[10px] uppercase font-bold bg-primary text-primaryAccent px-2 py-0.5 rounded-full">Oto</span>
              </div>
              <span className="text-xs text-muted-foreground">Her yanıtın altından tek tıkla PDF, Markdown veya düz metin çıktısı verir.</span>
            </div>

          </div>

        </div>
      </DialogContent>
    </Dialog>
    <AgentRunsPanel open={showRuns} onClose={() => setShowRuns(false)} authHeaders={authHeaders} />
    </>
  )
}
