import { useMemo } from "react";
import { FileCode2, Copy, Check } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useState } from "react";

interface CodeViewerProps {
  filePath: string | null;
  content: string;
  isStreaming: boolean;
}

/**
 * Syntax-highlighted code viewer using a <pre><code> block.
 * Highlights HTML, CSS, JS tokens with color classes.
 */
function highlightLine(line: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  let remaining = line;
  let key = 0;

  const patterns: [RegExp, string][] = [
    // HTML comments
    [/^(<!--[\s\S]*?-->)/, "text-slate-500 italic"],
    // HTML tags
    [/^(<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?>)/, "text-indigo-400"],
    // Strings
    [/^("[^"]*"|'[^']*'|`[^`]*`)/, "text-emerald-400"],
    // JS keywords
    [
      /^(const|let|var|function|return|if|else|for|while|class|import|export|default|from|async|await|new|this|try|catch|throw)\b/,
      "text-purple-400 font-medium",
    ],
    // CSS properties
    [/^([a-z-]+)(?=\s*:)/, "text-cyan-400"],
    // Numbers
    [/^(\d+\.?\d*)/, "text-amber-400"],
    // Punctuation
    [/^([{}()[\];:,=+\-*/<>!&|?.]+)/, "text-slate-500"],
  ];

  while (remaining.length > 0) {
    let matched = false;
    for (const [pattern, className] of patterns) {
      const match = remaining.match(pattern);
      if (match) {
        tokens.push(
          <span key={key++} className={className}>
            {match[1]}
          </span>
        );
        remaining = remaining.slice(match[1].length);
        matched = true;
        break;
      }
    }
    if (!matched) {
      // Take one character as plain text
      const nextSpecial = remaining.slice(1).search(/[<"'`{}()[\];:,=+\-*/<>!&|?.0-9]/);
      const end = nextSpecial === -1 ? remaining.length : nextSpecial + 1;
      tokens.push(
        <span key={key++} className="text-slate-200">
          {remaining.slice(0, end)}
        </span>
      );
      remaining = remaining.slice(end);
    }
  }

  return tokens;
}

export default function CodeViewer({
  filePath,
  content,
  isStreaming,
}: CodeViewerProps) {
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => content.split("\n"), [content]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getLanguage = (path: string | null) => {
    if (!path) return "";
    const ext = path.split(".").pop()?.toLowerCase();
    switch (ext) {
      case "html":
        return "HTML";
      case "js":
        return "JavaScript";
      case "ts":
      case "tsx":
        return "TypeScript";
      case "css":
        return "CSS";
      case "json":
        return "JSON";
      default:
        return ext?.toUpperCase() || "";
    }
  };

  if (!filePath) {
    return (
      <div className="flex flex-col h-full bg-[#0D0E12]">
        <div className="px-4 py-2.5 border-b border-[#1E2030] shrink-0">
          <span className="text-xs text-slate-500">No file selected</span>
        </div>
        <div className="flex-1 flex items-center justify-center text-slate-600">
          <div className="text-center">
            <FileCode2 className="w-8 h-8 mx-auto mb-2" />
            <p className="text-xs">Select a file from the explorer</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#0D0E12]">
      {/* Tab Bar */}
      <div className="px-4 py-2 border-b border-[#1E2030] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
          <span className="text-xs text-white font-medium">{filePath}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1E2030] text-slate-400">
            {getLanguage(filePath)}
          </span>
          {isStreaming && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 animate-pulse">
              STREAMING
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-slate-400 hover:text-white hover:bg-[#1E2030]"
          onClick={handleCopy}
        >
          {copied ? (
            <Check className="w-3 h-3 text-emerald-400" />
          ) : (
            <Copy className="w-3 h-3" />
          )}
        </Button>
      </div>

      {/* Code Content */}
      <ScrollArea className="flex-1">
        <pre className="p-4 text-xs leading-5 font-mono">
          <code>
            {lines.map((line, i) => (
              <div key={i} className="flex">
                <span className="inline-block w-10 text-right pr-4 text-slate-600 select-none shrink-0">
                  {i + 1}
                </span>
                <span className="flex-1 whitespace-pre-wrap break-all">
                  {highlightLine(line)}
                </span>
              </div>
            ))}
            {isStreaming && (
              <div className="flex">
                <span className="inline-block w-10 text-right pr-4 text-slate-600 select-none shrink-0">
                  {lines.length + 1}
                </span>
                <span className="text-indigo-400 animate-pulse">▊</span>
              </div>
            )}
          </code>
        </pre>
      </ScrollArea>
    </div>
  );
}