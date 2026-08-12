interface Props {
  statusMessage?: string;
}

const AgentThinkingLoader = ({ statusMessage }: Props) => (
  <div className="flex items-center gap-3">
    <div className="flex items-center justify-center gap-1">
      <div className="size-2 animate-bounce rounded-full bg-primary/20 [animation-delay:-0.3s] [animation-duration:0.70s]" />
      <div className="size-2 animate-bounce rounded-full bg-primary/20 [animation-delay:-0.10s] [animation-duration:0.70s]" />
      <div className="size-2 animate-bounce rounded-full bg-primary/20 [animation-duration:0.70s]" />
    </div>
    {statusMessage && (
      <span className="text-xs text-primary/60 font-medium animate-pulse">
        {statusMessage}
      </span>
    )}
  </div>
)

export default AgentThinkingLoader
