/* Home (v2). One question and one field, nothing behind them. Under it: recent projects across the full row, the
   desktop app, AIVideo in your AI tools (MCP) with its tutorial, and a row of short tutorials. */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { sel, useAppState } from '@/data/store';
import type { Project } from '@/data/types';
import { Link, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { ProjectCard } from '@/ui/ProjectCard';
import { INTENTS, type IntentId } from './intents';
import { Stage } from './Stage';
import { AppBanner } from './AppBanner';
import { McpBanner } from './McpBanner';
import { Tutorials } from './Tutorials';
import './home.css';

export function Home() {
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  const startProject = useCallback(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    pageRef.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    composerRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="page hm-page" ref={pageRef}>
      <Stage composerRef={composerRef} />
      <div className="hm-below">
        <ProjectsSection onStart={startProject} />
        <AppBanner />
        <McpBanner />
        <Tutorials />
      </div>
    </div>
  );
}

/* ---------- projects: what needs you first, then pinned, then latest. One full row. ---------- */

const SHOWN = 10;

function ProjectsSection({ onStart }: { onStart: () => void }) {
  const s = useAppState();
  const client = s.viewer.role !== 'studio';
  const all = sel.projects(s);
  const needs = sel.needsMe(s);
  const pinned = s.pinned.map((id) => all.find((p) => p.id === id)).filter((p): p is Project => !!p);
  const seen = new Set<string>();
  const top = [...needs, ...pinned, ...all].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, SHOWN);

  return (
    <section className="hm-sec hm-projects" aria-labelledby="hm-projects-h">
      <div className="hm-sec-h">
        <h2 id="hm-projects-h" className="hm-h">Recent projects</h2>
        {all.length ? (
          <Link to={routes.projects()} className="link hm-more">All projects<Icon name="arrowRight" size={15} /></Link>
        ) : null}
      </div>

      {top.length ? (
        <ul
          className="hm-cards"
          // the right-edge fade goes once there is nothing more to scroll to
          ref={(el) => { if (el) el.toggleAttribute('data-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4); }}
          onScroll={(e) => { const el = e.currentTarget; el.toggleAttribute('data-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4); }}
        >
          {top.map((p) => <li key={p.id}><ProjectCard project={p} /></li>)}
          {top.length < 5 ? (
            <li>
              <button type="button" className="hm-new" onClick={onStart}>
                <span className="hm-new-m"><span className="hm-new-i"><Icon name="plus" /></span></span>
                <span className="hm-new-b">
                  <span className="hm-new-t">{client ? 'Write a brief' : 'Start a project'}</span>
                  <span className="hm-new-s">{client ? 'AIVideo Studio picks it up' : 'Describe it at the top'}</span>
                </span>
              </button>
            </li>
          ) : null}
        </ul>
      ) : (
        <div className="empty hm-empty">
          <b>{client ? 'Nothing from the studio yet' : 'No projects yet'}</b>
          <span>{client ? 'Write a brief above and AIVideo Studio picks it up from there.' : 'Describe the first one above.'}</span>
          <button type="button" className="btn sm" onClick={onStart}>{client ? 'Write a brief' : 'Start a project'}</button>
        </div>
      )}
    </section>
  );
}
