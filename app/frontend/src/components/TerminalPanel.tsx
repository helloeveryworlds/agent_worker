import { useEffect, useRef } from "react";
import { Terminal, Circle } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

export interface StreamLog {
  id: string;
  content: string;
  log_type: string;
  timestamp: string;
}

interface TerminalPanelProps {
  logs: StreamLog[];
  isBuilding: boolean;
}

const LOG_TYPE_STYLES: Record<string, string> = {
  system: "text-indigo-400",
  info: "text-slate-300",
  success: "text-emerald-400",
  error: "text-red-400",
  warning: "text-amber-400",
};

export default function TerminalPanel({ logs, isBuilding }: TerminalPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const formatTime = (dateStr: string) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString("en-US", {
        hour12: false,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return "";
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0A0B0D]">
      {/* Panel Header */}
      <div className="px-4 py-2.5 border-b border-[#1E2030] flex items-center justify-between shrink-0">
        <h2 className="text-xs font-semibold text-white flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-emerald-400" />
          Terminal
        </h2>
        {isBuilding && (
          <div className="flex items-center gap-1.5">
            <Circle className="w-2 h-2 fill-emerald-400 text-emerald-400 animate-pulse" />
            <span className="text-[10px] text-emerald-400">Live</span>
          </div>
        )}
      </div>

      {/* Log Output */}
      <ScrollArea className="flex-1 p-3 font-mono text-[11px]" ref={scrollRef}>
        {logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-600">
            <Terminal className="w-6 h-6 mb-2" />
            <p className="text-[10px]">Build logs will appear here...</p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {logs.map((log) => (
              <div key={log.id} className="flex gap-2 leading-relaxed">
                <span className="text-slate-600 shrink-0 select-none text-[10px]">
                  {formatTime(log.timestamp)}
                </span>
                <span
                  className={
                    LOG_TYPE_STYLES[log.log_type] || "text-slate-400"
                  }
                >
                  {log.content}
                </span>
              </div>
            ))}
            {isBuilding && (
              <div className="flex gap-2 leading-relaxed">
                <span className="text-slate-600 shrink-0 text-[10px]">
                  {"        "}
                </span>
                <span className="text-slate-500 animate-pulse">▊</span>
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}