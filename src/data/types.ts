/* The whole product is six nouns: Workspace, Project, Version, Note, LibraryItem, Direction.
   Each has a stable id that matches what Claude sees through the AIVideo MCP. */

export type Role = 'studio' | 'client' | 'guest';

export interface Person {
  id: string;
  name: string;
  short: string; // first name
  initials: string;
  /** 'studio' for AIVideo Studio people, otherwise the workspace id of their company. 'claude' for Claude. */
  org: string;
  role: Role;
  title: string;
  color: string; // avatar background
  ink: string; // avatar text
}

export interface Workspace {
  id: string;
  name: string;
  initials: string;
  bg: string;
  ink: string;
  /** one line Claude and people read: who they are, what we make for them */
  about: string;
}

export type Aspect = '9:16' | '16:9' | '1:1' | '4:5';
export type ProjectKind = 'explainer' | 'ugc' | 'ad' | 'concept' | 'music' | 'podcast';
export type ProjectStatus = 'concept' | 'progress' | 'review' | 'changes' | 'approved';

export interface Project {
  id: string; // e.g. prj_money_lesson
  workspaceId: string;
  title: string;
  kind: ProjectKind;
  aspect: Aspect;
  poster: string;
  brief: string;
  createdAt: string;
  updatedAt: string;
  members: string[]; // person ids
  versionIds: string[]; // oldest → newest
  /** the version the studio sent to the client for review, if any */
  reviewVersionId?: string;
  approvedVersionId?: string;
  shareId?: string;
  /** has a canvas (concepts, references) */
  hasCanvas: boolean;
  /** studio is working on it right now (e.g. Claude is making the next version) */
  working?: { by: string; via?: string; what: string; since: string };
  /** the folder it is grouped in on the Projects page; none = loose */
  folderId?: string;
  /** who may open its links: anyone who has one (the default), or only the people on the project */
  linkAccess?: 'anyone' | 'members';
}

/** A way to group a client's projects on the Projects page. Deleting one never deletes its projects. */
export interface Folder { id: string; workspaceId: string; name: string; createdAt: string }

export interface VersionChange {
  text: string;
  noteId?: string;
}

/** One video in a project. A project can hold several (a main cut, cut-downs, one per speaker, Ad 1–4…).
    Each timeline has its own versions, and is sent for review and approved on its own. */
export interface Timeline {
  id: string; // tl_…
  projectId: string;
  name: string;
  aspect: Aspect;
  order: number;
  createdAt: string;
  /** the folder this video sits in inside its project ("Hooks", "Cut-downs"); none = loose */
  folder?: string;
  /** the version of this video that the link to all videos shows; none = the video is not in that link */
  reviewVersionId?: string;
  approvedVersionId?: string;
  /** someone set "Changes requested" by hand on this version */
  changesVersionId?: string;
  /** someone set "In review" by hand on this version: open notes don't turn it into "Changes requested" */
  reviewSetVersionId?: string;
}

export interface Version {
  id: string; // ver_money_3
  projectId: string;
  timelineId: string;
  n: number;
  src: string;
  poster: string;
  strip?: string; // horizontal filmstrip image for the timeline
  duration: number; // seconds
  createdAt: string;
  by: string; // person id or 'claude'
  via?: string; // "Eduardo's Claude Code"
  changes: VersionChange[];
}

export type NoteStatus = 'open' | 'claude' | 'fixed' | 'resolved';

export interface Stroke {
  /** normalized 0..1 points over the video frame */
  points: [number, number][];
  color: string;
}

export interface Reply {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface Note {
  id: string; // nte_…
  projectId: string;
  versionId: string;
  t: number; // seconds
  tEnd?: number;
  authorId: string;
  body: string;
  createdAt: string;
  drawing?: Stroke[];
  visibility: 'everyone' | 'studio';
  status: NoteStatus;
  fixedInVersionId?: string;
  replies: Reply[];
  /** a note on a line of the Doc instead of a moment of a video (versionId is '' and t is 0 then) */
  blockId?: string;
}

/* ---------- the Doc: one page per project. The brief, the script, the plan: whatever needs writing down. ---------- */
export type DocBlockType = 'p' | 'h' | 'task' | 'li' | 'quote' | 'media' | 'frame' | 'gallery' | 'cut';
/** the kinds of block that are a line of writing (the rest show something: media, a frame, the video) */
export const isTextBlock = (t: DocBlockType): boolean => t === 'p' || t === 'h' || t === 'task' || t === 'li' || t === 'quote';

/** one picture, clip or sound in the page. Made here or kept in the project's media it points at that (`gen`) and
    follows it, so a picture still being made shows up the moment it is ready; anything else carries itself. */
export interface DocMedia {
  id: string; // dm_…
  /** a generation in this project's media */
  gen?: string;
  kind?: GenKind;
  src?: string;
  poster?: string;
  name?: string;
  duration?: number;
  aspect?: Aspect;
  /** a storyboard frame: the line of the script it shows */
  text?: string;
  /** the still this clip was animated from, so the frame can come back */
  was?: string;
}

export interface DocBlock {
  id: string; // blk_…
  type: DocBlockType;
  /** the line's text: inline HTML limited to <b>, <i> and <a> */
  html: string;
  /** bumped when something other than the person typing changes the text, so the line redraws */
  rev?: number;
  /* a task is a line with a name and a date */
  done?: boolean;
  assigneeId?: string;
  /** the day it is due, as an ISO date */
  due?: string;
  /** who asked */
  by?: string;
  /** where the work happens, when it is not the page itself */
  target?: { view: 'editor' | 'canvas'; tl?: string };
  /** media: everything in this folder of the project's media, shown as a strip */
  folder?: string;
  /** frame: a direction on the board, shown as a picture */
  directionId?: string;
  /** gallery: the pictures, clips and sounds that sit in the page here, in order. `html` is their caption. */
  items?: DocMedia[];
  /** gallery: a storyboard, where every frame stands over the line it shows */
  board?: boolean;
  /** gallery, while it is empty: what it is about to make */
  make?: GenKind;
  /** cut: which of the project's videos plays here (the first when missing) */
  tl?: string;
}

export interface DocSnapshot { id: string; at: string; by: string; title: string; blocks: DocBlock[] }

export interface Doc {
  projectId: string;
  blocks: DocBlock[];
  updatedAt: string;
  updatedBy: string;
  /** kept by itself whenever someone starts changing a page that another person, or an earlier day, left */
  history: DocSnapshot[];
}

/** The six creative resources AVA and Claude use by name, and 'file': a plain clip, picture, sound or document kept
    in a folder, which has no role of its own until someone makes it a character, a product or a style. */
export type LibraryKind = 'brand' | 'character' | 'product' | 'style' | 'voice' | 'skill' | 'file';
/** what a plain file is (LibraryItem.file) */
export interface LibraryFile { type: 'video' | 'image' | 'audio' | 'code' | 'other'; ext: string; duration?: number; text?: string }

export interface VoiceTake {
  id: string;
  text: string;
  src: string;
  duration: number;
  createdAt: string;
  by: string;
}

/* ---------- Libraries: canvases made of sections ---------- */
/** A framed section on a library canvas. Preset sections (characters, voices…) give new things their kind;
    a custom section can hold any kind. */
export interface LibrarySection {
  id: string; // sec_…
  kind: LibraryKind | 'custom';
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Library {
  id: string; // lbr_…
  workspaceId: string;
  /** set on a library that is one person's own: only they see it and what is in it */
  ownerId?: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  by: string;
  sections: LibrarySection[];
}

/* ---------- Formats: a project saved so it can be made again ---------- */
export interface Format {
  id: string; // fmt_…
  workspaceId: string;
  name: string;
  category: string; // UGC, Lessons, Hooks…
  /** the meta line on the card: "UGC review, 4 scenes, 15 s" */
  summary: string;
  description: string;
  sourceProjectId?: string;
  poster: string;
  video?: string;
  aspect: Aspect;
  scenes: number;
  duration?: number;
  by: string;
  createdAt: string;
  uses: number;
}

export interface LibraryItem {
  id: string; // lib_…
  workspaceId: string;
  /** which library and section it sits in */
  libraryId?: string;
  sectionId?: string;
  kind: LibraryKind;
  name: string;
  /** what Claude reads: when and how to use this */
  description: string;
  images: string[];
  video?: string;
  audio?: string;
  tags: string[];
  usedIn: string[]; // project ids
  createdAt: string;
  updatedAt: string;
  by: string;
  colors?: { name: string; hex: string }[];
  fonts?: { name: string; role: string }[];
  voice?: { settings: { stability: number; style: number; speed: number }; takes: VoiceTake[]; accent: string };
  skill?: { body: string; trigger: string };
  /** set on a plain file (kind 'file'): what it is */
  file?: LibraryFile;
  /** position on the Board view (a view, not storage) */
  board?: { x: number; y: number; w: number };
}

export type DirectionStatus = 'proposed' | 'chosen' | 'passed';

export interface Direction {
  id: string; // dir_…
  projectId: string;
  code: string; // V1
  title: string;
  rationale: string;
  images: string[];
  status: DirectionStatus;
  /** who chose it and when (set by chooseDirection) */
  chosenBy?: string;
  chosenAt?: string;
  likes: string[]; // person ids
  comments: Reply[];
  /** canvas frame */
  frame: { x: number; y: number; w: number; h: number };
}

export type ActivityVerb = 'commented' | 'approved' | 'delivered' | 'shared' | 'added' | 'resolved' | 'chose' | 'liked' | 'requested';

export interface Activity {
  id: string;
  workspaceId: string;
  projectId?: string;
  actorId: string;
  verb: ActivityVerb;
  /** short object text: "Money lesson", "4 frames to Holiday directions" */
  text: string;
  quote?: string;
  t?: number;
  noteId?: string;
  versionId?: string;
  createdAt: string;
  thumb?: string;
}

export interface ClaudeSession {
  id: string;
  personId: string;
  app: 'Claude Code' | 'Claude' | 'claude.ai';
  device: string;
  lastActive: string;
  projectId?: string;
  status: 'active' | 'idle';
}

export type TrayKind = 'note' | 'project' | 'version' | 'library' | 'direction';
export interface TrayItem {
  kind: TrayKind;
  id: string;
}

export type ClaudeTarget = 'code' | 'chat' | 'web' | 'copy';

/* ---------- Playground: everything generated for a project ---------- */
export type GenKind = 'video' | 'image' | 'audio';
export interface Generation {
  id: string; // gen_…
  projectId: string;
  kind: GenKind;
  prompt: string;
  model: string;
  src: string;
  poster?: string;
  duration?: number;
  aspect: Aspect;
  status: 'generating' | 'ready';
  createdAt: string;
  by: string; // person id or 'ava' or 'claude'
  folder?: string;
  favorite?: boolean;
  /** set when it was saved to the Library */
  libraryId?: string;
  /** brought in by a person (footage, pictures, sound), not generated */
  upload?: boolean;
  /** DEMO ONLY: what this one turns out to be when it is ready (otherwise it borrows the next sample of its kind) */
  want?: { src: string; poster?: string; duration?: number };
}

/* ---------- AVA: the in-app copilot ---------- */
export type AvaStepKind = 'read' | 'search' | 'generate' | 'edit' | 'render' | 'think' | 'library';
export interface AvaStep {
  id: string;
  kind: AvaStepKind;
  label: string;
  detail?: string;
  media?: string[];
  status: 'running' | 'done';
}
export interface AvaMessage {
  id: string;
  role: 'user' | 'ava';
  authorId?: string; // for user messages
  text: string;
  steps?: AvaStep[];
  suggestions?: string[];
  /** a link AVA offers, e.g. to a new version */
  link?: { label: string; to: string };
  streaming?: boolean;
  createdAt: string;
}

export interface Viewer {
  personId: string;
  role: Role;
}

export interface Permissions {
  generate: 'ask' | 'allow';
  generateLimit: number;
  resolveNotes: boolean;
  shareWithClient: boolean;
  deliverVersions: boolean;
}

export interface State {
  v: number;
  viewer: Viewer;
  workspaceId: string;
  theme: 'dark' | 'light' | 'system';
  sidebarCollapsed: boolean;
  timelineOpen: boolean;
  people: Person[];
  workspaces: Workspace[];
  projects: Project[];
  versions: Version[];
  notes: Note[];
  library: LibraryItem[];
  directions: Direction[];
  activity: Activity[];
  sessions: ClaudeSession[];
  pinned: string[]; // project ids, per viewer in a real product
  favorites: string[];
  recent: string[]; // project ids, most recent first
  tray: TrayItem[];
  claudeTarget: ClaudeTarget;
  /** defaults; each client can override them in permissionsBy (read with sel.permissions) */
  permissions: Permissions;
  permissionsBy?: Record<string, Permissions>;
  /** guest name for share links */
  guestName?: string;
  generations: Generation[];
  timelines: Timeline[];
  formats: Format[];
  folders: Folder[];
  libraries: Library[];
  /** one page per project */
  docs: Doc[];
  /** AVA dock open/closed, and one thread per project (key = project id) or 'home' */
  avaOpen: boolean;
  ava: Record<string, AvaMessage[]>;
}
