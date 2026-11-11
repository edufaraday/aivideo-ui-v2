/* Home · AIVideo in your AI tools. Left: what it is and the two values you need (name and URL), each copyable.
   Right: a crafted setup card that takes on the selected client's colour (a soft light from the top corner, a tinted
   hairline, the step numbers and the copy action). Simple generic marks drawn inline, not traced logos. */
import { useState, type ReactNode } from 'react';
import { Icon } from '@/ui/Icon';
import { copyText } from '@/ui/toast';
import { GemMark } from './AppBanner';
import './mcp.css';

const NAME = 'AIVideo';
const URL = 'https://mcp.aivideo.com/mcp';
const CLI = `claude mcp add --transport http aivideo ${URL}`;
const JSON_SNIPPET = `{
  "mcpServers": {
    "aivideo": { "url": "${URL}" }
  }
}`;

type Client = 'claude' | 'chatgpt' | 'cursor' | 'code';

function Mark({ id, size = 16 }: { id: Client; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (id === 'claude') {
    return (
      <svg {...common} strokeWidth={2.4}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
          <line key={a} x1="12" y1="12" x2="12" y2={i % 2 ? 4.6 : 2.6} transform={`rotate(${a} 12 12)`} />
        ))}
      </svg>
    );
  }
  if (id === 'chatgpt') {
    return (
      <svg {...common} strokeWidth={1.7}>
        {[0, 60, 120].map((a) => <ellipse key={a} cx="12" cy="12" rx="9" ry="4.4" transform={`rotate(${a} 12 12)`} />)}
      </svg>
    );
  }
  if (id === 'cursor') {
    return (
      <svg {...common} strokeWidth={1.7}>
        <path d="M12 2.6 20.4 7.3v9.4L12 21.4l-8.4-4.7V7.3z" />
        <path d="M3.6 7.3 12 12l8.4-4.7M12 12v9.4" />
      </svg>
    );
  }
  return (
    <svg {...common} strokeWidth={1.9}>
      <rect x="2.5" y="3.5" width="19" height="17" rx="4.5" />
      <path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4" />
    </svg>
  );
}

const CLIENTS: { id: Client; label: string; where: string }[] = [
  { id: 'claude', label: 'Claude', where: 'Claude on web and desktop' },
  { id: 'chatgpt', label: 'ChatGPT', where: 'ChatGPT with developer mode' },
  { id: 'cursor', label: 'Cursor', where: 'The Cursor editor' },
  { id: 'code', label: 'Claude Code', where: 'Claude Code in your terminal' },
];

function Path({ parts }: { parts: string[] }) {
  return (
    <span className="hm-mcp-path">
      {parts.map((p, i) => (
        <span key={p}>{i ? <Icon name="chevronRight" size={12} /> : null}<b>{p}</b></span>
      ))}
    </span>
  );
}

function Code({ text, label, file, prompt }: { text: string; label: string; file: string; prompt?: boolean }) {
  return (
    <div className="mx-code">
      <div className="mx-code-h">
        <span className="mx-code-dots" aria-hidden="true"><i /><i /><i /></span>
        <span className="mx-code-f">{file}</span>
        <button type="button" className="mx-code-cp" aria-label={`Copy ${label}`} onClick={() => void copyText(text, 'Copied')}>
          <Icon name="copy" size={13} />Copy
        </button>
      </div>
      <pre><code>{prompt ? <span className="mx-code-p" aria-hidden="true">$ </span> : null}{text}</code></pre>
    </div>
  );
}

function CopyUrl() {
  return (
    <button type="button" className="mx-chip" onClick={() => void copyText(URL, 'URL copied')}>
      <Icon name="copy" size={14} />Copy URL
    </button>
  );
}

const STEPS: Record<Client, ReactNode[]> = {
  claude: [
    <>Open <Path parts={['Settings', 'Connectors', 'Add custom connector']} /></>,
    <><span>Name it <b>{NAME}</b> and paste the URL.</span><CopyUrl /></>,
    <>Connect, sign in, and ask Claude to make a video with AIVideo.</>,
  ],
  chatgpt: [
    <>Open <Path parts={['Settings', 'Connectors', 'Developer mode']} /> and choose <b>Create</b>.</>,
    <><span>Name it <b>{NAME}</b> and paste the URL.</span><CopyUrl /></>,
    <>Sign in, then pick AIVideo from the tools in any chat.</>,
  ],
  cursor: [
    <>Open <Path parts={['Settings', 'MCP', 'Add new MCP server']} /></>,
    <>Paste this into <b>mcp.json</b>:<Code text={JSON_SNIPPET} label="the MCP config" file="mcp.json" /></>,
    <>Save, sign in when asked, and ask the agent to make a video.</>,
  ],
  code: [
    <>Open a terminal in your project.</>,
    <>Run the install command:<Code text={CLI} label="the install command" file="Terminal" prompt /></>,
    <>Start <b>claude</b>, run <b>/mcp</b> to sign in, then ask for a video.</>,
  ],
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="hm-mcp-f">
      <span className="hm-mcp-fl">{label}</span>
      <span className="hm-mcp-fv" title={value}>{value}</span>
      <button type="button" className="ib hm-mcp-fc" onClick={() => void copyText(value, `${label} copied`)} aria-label={`Copy the ${label.toLowerCase()}`} title="Copy">
        <Icon name="copy" size={16} />
      </button>
    </div>
  );
}

export function McpBanner() {
  const [client, setClient] = useState<Client>('claude');
  const steps = STEPS[client];
  const cur = CLIENTS.find((c) => c.id === client)!;

  return (
    <section className="hm-mcp mx" data-client={client} aria-labelledby="hm-mcp-h">
      <span className="mx-amb" aria-hidden="true" />
      <div className="hm-mcp-l">
        <span className="hm-app-icon hm-mcp-icon" aria-hidden="true"><GemMark size={36} /></span>
        <div className="hm-mcp-c">
          <span className="mx-eyebrow">MCP connector</span>
          <h2 id="hm-mcp-h" className="hm-app-t">Use AIVideo from your AI tools</h2>
          <p className="hm-app-p">Add AIVideo as a connector and make, edit and review videos without leaving your chat.</p>
          <div className="hm-mcp-fs">
            <Field label="Name" value={NAME} />
            <Field label="URL" value={URL} />
          </div>
        </div>
      </div>

      <div className="mx-card">
        <span className="mx-glow" aria-hidden="true" />
        <div className="mx-tabs" role="tablist" aria-label="Your AI tool">
          {CLIENTS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              id={`hm-mcp-t-${c.id}`}
              aria-selected={client === c.id}
              aria-controls="hm-mcp-steps"
              className="mx-tab"
              data-c={c.id}
              onClick={() => setClient(c.id)}
            >
              <span className="mx-tab-mk"><Mark id={c.id} /></span>
              {c.label}
            </button>
          ))}
        </div>

        <div className="mx-head" key={client}>
          <span className="mx-logo"><Mark id={client} size={26} /></span>
          <div className="mx-head-t">
            <span className="mx-head-k">Set up in {cur.label}</span>
            <span className="mx-head-s">{cur.where} · about a minute</span>
          </div>
        </div>

        <ol className="mx-steps" id="hm-mcp-steps" role="tabpanel" aria-labelledby={`hm-mcp-t-${client}`}>
          {steps.map((st, i) => (
            <li key={`${client}-${i}`} className="mx-step" style={{ animationDelay: `${i * 50}ms` }}>
              <span className="mx-n" aria-hidden="true">{i + 1}</span>
              <div className="mx-st">{st}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
