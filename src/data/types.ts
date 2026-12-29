/* The whole product is six nouns: Workspace, Project, Version, Note, LibraryItem, Direction.
   Each has a stable id that matches what Claude sees through the AIVideo MCP. */

import type { MetricId } from './metrics';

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

/** the shape of a picture. Projects are made in the first four; a generated take can also be the other shapes a
    model makes (4:3, 3:4, 21:9). */
export type Aspect = '9:16' | '16:9' | '1:1' | '4:5' | '4:3' | '3:4' | '21:9';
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
  /** who started it (the first person on it, when nobody said) */
  by?: string;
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
  /** it is a task on a board: the card and the project are the same thing */
  task?: TaskPlace;
  /** conversations with AVA beyond the project's first one, oldest first (ava/chats.ts) */
  chats?: ProjectChat[];
  /** the section it sits under, on the Projects page or in its folder */
  sectionId?: string;
  /** what each person on it may do (none: edit), and people asked by email who have not joined yet */
  roles?: Record<string, ShareRole>;
  invited?: Invite[];
  /** what everyone on the team may do with it (edit, when not said); null: only the people on it */
  teamRole?: ShareRole | null;
}
/** what someone a thing was shared with may do there */
export type ShareRole = 'edit' | 'comment' | 'view';
export interface Invite { email: string; role: ShareRole; at: string }
/** One more conversation in a project. Its messages are in `State.ava[`${projectId}/${id}`]`; the project's first
    conversation is keyed by the project's id alone. A conversation is named by its first line. */
export interface ProjectChat { id: string; createdAt: string }

/** A way to group a client's projects on the Projects page. Deleting one never deletes its projects. */
export interface Folder {
  id: string; workspaceId: string; name: string; createdAt: string;
  /** who made it */
  by?: string;
  /** 'private': only the person who made it sees the folder and what is in it. 'team' (the default): everyone on the team. */
  access?: 'private' | 'team';
  /** the section of the Projects page it sits under (State.spaceSections, key `<workspace>:projects`) */
  sectionId?: string;
  /** people a private folder was shared with, and people asked by email */
  shared?: Record<string, ShareRole>;
  invited?: Invite[];
  /** what everyone on the team may do with it, while the team sees it (edit, when not said) */
  teamRole?: ShareRole;
}

export interface VersionChange {
  text: string;
  noteId?: string;
}

/* ---------- Compositions: what a timeline holds ---------- */
/** A timeline is a composition: tracks of clips, each with a place and a length. Media tracks hold clips and
    pictures (a higher track covers a lower one), audio tracks hold voices and sound, text tracks hold titles and
    captions. A render is a frozen copy of it. */
export type TrackKind = 'media' | 'audio' | 'text';
export type ClipKind = 'video' | 'image' | 'audio' | 'text';
export interface Clip {
  id: string;
  kind: ClipKind;
  label: string;
  /** where it starts on the timeline, and how long it runs (seconds) */
  start: number;
  dur: number;
  src?: string;
  poster?: string;
  /** where in its source the clip begins */
  in?: number;
  /** how long the source is, when known: a clip cannot be stretched past it */
  max?: number;
  /** a clip whose sound sits on an audio track of its own plays silent */
  mute?: boolean;
  /** text: the look it was added with; audio: 'voice' or 'sound' */
  style?: string;
  /** a transition into this clip, and an effect on it (names from the Media Panel) */
  tr?: string;
  fx?: string;
  /** switched off: it keeps its place on the timeline and is left out of the picture and the sound */
  off?: boolean;
  /** it cannot be moved, trimmed or cut until it is unlocked */
  locked?: boolean;
}
/** `hidden`: the whole track is left out (a sound track is silent). `locked`: nothing on it can be changed. */
export interface Track { id: string; kind: TrackKind; clips: Clip[]; hidden?: boolean; locked?: boolean }
export interface Composition { tracks: Track[] }

/** One timeline in a project: a composition of its own (the main cut, a cut-down, a variation, one per speaker…).
    Every render of it is a version of that timeline, sent for review and approved on its own. */
export interface Timeline {
  id: string; // tl_…
  projectId: string;
  name: string;
  aspect: Aspect;
  /** its pictures fill the frame (cropped to it) instead of fitting inside it */
  fill?: boolean;
  order: number;
  createdAt: string;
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
  /** a render made in the Editor keeps the composition it was made from, and plays it */
  comp?: Composition;
  /** the dimensions it was rendered at, and whether its pictures filled them: a render keeps both when its timeline changes */
  aspect?: Aspect;
  fill?: boolean;
}

/* ---------- Project context: what a project has learned ---------- */
export type ContextSource = 'you' | 'notes' | 'ads' | 'ava' | 'chat' | 'file';
export interface ContextEntry {
  id: string;
  text: string;
  source: ContextSource;
  at: string;
  by?: string;
  /** learned from a note: the render it was written on */
  versionId?: string;
  noteId?: string;
  /** kept by a folder: the project it was learned in */
  projectId?: string;
  /** learned from a document: which one */
  fileId?: string;
  /** learned in a conversation: its key in State.ava */
  chatKey?: string;
  /** what it is about, when its words alone would file it wrong (one of knowledge.ts's TOPICS) */
  topic?: string;
}
/** What a project knows, or what a folder knows for every project in it (the same shape, kept under the folder's id). */
export interface ProjectContext {
  /** what AVA and Claude should always keep in mind here */
  instructions: string;
  entries: ContextEntry[];
  /** the sources that feed it: notes on renders, and ad results once connected */
  fromNotes: boolean;
  ads: boolean;
  /** what it was pointed at when it began or later: other projects, boards, Library things, conversations */
  refs?: Ref[];
  /** documents handed to it to read (a brand book, a client's brief) */
  files?: ContextFile[];
  /** sources and integrations switched off at this level: AVA does not read them here */
  off?: string[];
}
/** Something that exists in the product and can be pointed at from a sentence ("/"): it rides along as context. */
export type RefKind = 'project' | 'board' | 'thing' | 'talk' | 'folder' | 'source';
export interface Ref { kind: RefKind; id: string }
/** A document given to a context to read. `learned` lines are what AVA took from it. */
export interface ContextFile {
  id: string; name: string; ext: string; pages?: number; size: string; at: string; by: string;
  /** what it is, in a line, and what was taken from it */
  about: string;
  learned: string[];
}

/* ---------- Integrations: what the organization has connected ---------- */
export type IntegrationId = 'discord' | 'slack' | 'meta' | 'tiktok' | 'youtube' | 'github' | 'whatsapp' | 'drive' | 'notion';
/** One connection, made once for the organization. Everything that needs its data asks for it by id. */
export interface Connection {
  id: IntegrationId; at: string; by: string; account: string;
  /** where what a place says belongs: a folder's or a project's id; a place not named here serves the whole organization */
  map?: Record<string, string>;
  /** an ad account only: AVA may create and change ads in it, and never plans more than `cap` dollars a day.
      Without it the connection only reads. Given once, with the first launch. */
  manage?: { cap: number; at: string; by: string };
}
/** One change to what a level knows, written down as it happens: who, when, and what it said before. */
export interface ContextChange {
  id: string;
  kind: 'added' | 'changed' | 'removed' | 'restored' | 'document' | 'forgot' | 'connected' | 'disconnected';
  at: string; by: string;
  /** the level it happened at: the organization's key, a folder's id or a project's id */
  key: string;
  text?: string; before?: string; entryId?: string;
  /** a document's or an integration's name, and how many lines came or went with it */
  name?: string; n?: number;
  /** the gathered line this corrects: the rule written in its place is the same line, not a new one */
  from?: string;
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
  /** a comment drawn in the Editor on a cut that is not rendered yet: it waits on its timeline (versionId is '')
      and joins the next render of it, so it stays with the picture it was made on */
  tlId?: string;
}

/* ---------- the Doc: one page per project. The brief, the script, the plan: whatever needs writing down. ---------- */
export type DocBlockType = 'p' | 'h' | 'task' | 'li' | 'ol' | 'quote' | 'hr' | 'media' | 'frame' | 'gallery' | 'cut';
/** the kinds of block that are a line of writing (the rest show something: media, a frame, the video) */
export const isTextBlock = (t: DocBlockType): boolean => t === 'p' || t === 'h' || t === 'task' || t === 'li' || t === 'ol' || t === 'quote';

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
  /** the line's text: inline HTML limited to <b>, <i>, <u>, <s>, <code> and <a> */
  html: string;
  /** how a sentence is set on the page; left when nothing is said */
  align?: 'center' | 'right';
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
  /** how the section started (a preset or 'custom'); every section holds anything and can be renamed */
  kind: LibraryKind | 'custom';
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A section at the top of a space (Personal or Team): a name that folders sit under. */
export interface SpaceSection { id: string; title: string }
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
  /** a folder inside another folder, and the section of that folder it sits under */
  parentId?: string;
  sectionId?: string;
  /** projects whose new work arrives in this folder by itself */
  syncProjectIds?: string[];
  /** what of each of those projects arrives (project id → kinds); none: its renders */
  syncKinds?: Record<string, MaterialKind[]>;
  /** people a personal folder was shared with, and people asked by email */
  shared?: Record<string, ShareRole>;
  invited?: Invite[];
  /** what everyone on the team may do with it, while the team sees it (edit, when not said) */
  teamRole?: ShareRole;
}
/** What a project holds, as the kinds a Storage folder can take or follow. */
export type MaterialKind = 'render' | 'generated' | 'uploaded' | 'code' | 'other';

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
  /** a render kept in the Library: the version it is. Its notes stay with the render, wherever it is opened. */
  renderId?: string;
  /** brought from a project: the material it is there, so it is never brought twice */
  fromId?: string;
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

export type ActivityVerb = 'commented' | 'approved' | 'delivered' | 'shared' | 'added' | 'resolved' | 'chose' | 'liked' | 'requested' | 'assigned' | 'invited';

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
  /** who it is for, when it is for one person: the one a task was assigned to, the one who was invited */
  toId?: string;
  /** where it leads when it is not a project: a path in the app */
  href?: string;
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
/* ---------- what a conversation shows besides words: it is about video, so it carries pictures and time ---------- */
/** A moment of a video: one timeline of a project at a time (a stretch when `tEnd` is set). With `versionId` it is
    that render's picture; without, the timeline as it stands. */
export interface MomentRef {
  projectId: string;
  tl?: string;
  versionId?: string;
  t: number;
  tEnd?: number;
  /** the picture of it, kept with the message when it was pointed at on screen */
  still?: string;
}
/** Something a line points at: a moment of a video, or a piece of footage, a picture or a sound. */
export type AvaRef =
  | ({ k: 'moment' } & MomentRef)
  | { k: 'media'; id?: string; name: string; kind: GenKind; src: string; poster?: string; aspect?: Aspect; duration?: number }
  | { k: 'video'; projectId: string; tl?: string };

/** One line of a list of moments: where, who it is from, and what it is about. */
export interface MomentLine { at: MomentRef; by?: string; text: string; noteId?: string; mark?: string }
/** What an answer shows under its words. Every one of them is a picture of the work, not a description of it. */
export type AvaPart =
  /** a few numbers, read at a glance */
  | { k: 'figures'; items: { label: string; value: string; note?: string }[] }
  /** videos, each as its own frame, with what there is to say about it */
  | { k: 'videos'; items: { projectId: string; tl?: string; lead?: string; text?: string }[] }
  /** people and a count each, as bars of one scale */
  | { k: 'people'; unit: string; items: { personId: string; value: number }[] }
  /** moments of a video, each with its frame */
  | { k: 'moments'; items: MomentLine[] }
  /** what was made: pictures and clips, by the id of each (they fill in as they arrive) */
  | { k: 'frames'; gens: string[]; srcs?: string[]; names?: string[] }
  /** a change to a timeline: the cut before and after, which can be played and taken back */
  | { k: 'cut'; projectId: string; tl: string; what: string; from: number; to: number; before: Composition; after: Composition; undone?: boolean }
  /** two renders of one video over each other, with a line to wipe between them */
  | { k: 'compare'; projectId: string; a: string; b: string; changes?: { t?: number; text: string }[] }
  /** a render that was made here */
  | { k: 'slate'; versionId: string }
  /** a campaign: its creatives with what each one costs, and the one thing to decide. It shows the campaign as it
      stands now; once a later answer shows it again, this one keeps only what it said (`was`). */
  | { k: 'campaign'; id: string; was?: string }
  /** what was asked to be seen, drawn as the widget it would be on Home (home/widgets/view.ts) */
  | { k: 'view'; size: WidgetSize; view: ViewSpec; also?: ViewSpec }
  /** folders to choose from, when a request for ads does not say which videos (ads/Pick.tsx) */
  | { k: 'folders'; ids: string[] }
  /** things AVA knows, each one openable to where it came from. `key` is the level they were read at; a line
      that was changed shows what it said before. `more` leads to all of them on Memory's page. */
  | { k: 'memory'; key: string; items: { id: string; text: string; before?: string; gone?: boolean }[]; more?: { n: number; to: string } }
  /** what was asked of the console: the settings a take was made with, under the words that asked for it */
  | { k: 'console'; kind: GenKind; model: string; settings: string[]; refs?: { name: string; thumb?: string }[] };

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
  /** what a person's line points at */
  refs?: AvaRef[];
  /** what AVA's answer shows under its words */
  parts?: AvaPart[];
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

/** A conversation with AVA that has no workspace of its own (yet). It is a project at heart: what was said is kept,
    it can be picked up again, and one click gives it a Doc, a Canvas and an Editor (it becomes a project, and the
    same conversation goes on in that project's chat). Its messages are in `State.ava[talk.id]`. */
export interface Talk {
  id: string; // c_…
  workspaceId: string;
  by: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** where it was started: AVA acts there when asked about "this folder" or "this board" */
  place?: Place;
  /** a brief AVA drafted while talking: it becomes the page when the conversation becomes a project */
  draft?: { title: string; kind: ProjectKind; aspect: Aspect; brief: string };
  /** it became this project: the conversation lives on in that project's chat */
  projectId?: string;
  /** the chat's context: what was added to it, which AVA reads while it answers here */
  context?: Ref[];
  /** documents and sound that were brought into it (pictures and footage ride on the line that brought them): `at` is that line */
  files?: { id: string; name: string; kind: 'doc' | 'sheet' | 'audio'; note?: string; src?: string; at: string }[];
  /** writing that was made in it: the answer that holds it, and what it is */
  texts?: Record<string, { title: string; kind: 'script' | 'brief' | 'concept' }>;
  /** the oldest part, once it was summarized to make room: up to which line, and the tokens before and after */
  summary?: { upTo: string; was: number; now: number };
}
/** A board: columns of cards. A card is a project placed on the board (Project.task), so a task and the project
    where the work happens are one thing: opening a card opens the project's Doc, where the brief is. */
export interface BoardColumn { id: string; name: string; /** cards here count as finished */ done?: boolean }
export interface Board {
  id: string; // brd_…
  workspaceId: string;
  name: string;
  columns: BoardColumn[];
  createdAt: string;
  by: string;
}
/** where a project stands as a task: the board, the column, its place in the column, who has it and for when */
export interface TaskPlace { boardId: string; col: string; order: number; assigneeId?: string; due?: string }

/** A widget on a person's Home: one small picture of something they chose to watch. */
export type WidgetKind = 'metric' | 'board' | 'next' | 'ads' | 'rank' | 'view';
export type WidgetSize = 's' | 'm' | 'l';
/** What a sentence asks to see, kept as a question the widget asks the workspace again each time it is drawn
    (home/widgets/view.ts): where to look, whose, which ones, since when. How it is drawn follows from what comes
    back, never from the request. */
export type ViewSource = 'tasks' | 'projects' | 'progress' | 'things' | 'renders' | 'comments' | 'campaigns' | 'adVideos' | 'activity' | 'links';
export interface ViewSpec {
  source: ViewSource;
  /** things in Storage: which kind, and for plain files which type */
  thing?: LibraryKind;
  file?: 'video' | 'image' | 'audio';
  /** whose: the person a task is assigned to, or who made the thing */
  who?: string;
  /** which ones: open (active), done, late, paused */
  state?: 'open' | 'done' | 'late' | 'paused';
  /** only what was made or touched in the last N days, and only in this project */
  days?: number;
  project?: string;
  /** campaigns: the figures asked for, in the order they were said, and the month they are read over.
      The ad account's videos are ranked by the first figure, the best first unless the weakest were asked for. */
  cols?: string[];
  period?: 'last';
  low?: true;
  /** shortcuts: what they open (a project, folder or board id, or a page's name) */
  to?: string[];
}
export interface Widget {
  id: string; // wdg_…
  kind: WidgetKind;
  size: WidgetSize;
  /** metric: what is counted each day, what it stands next to, and over how many days */
  metric?: MetricId;
  compare?: MetricId;
  days?: 7 | 14 | 30;
  /** board: which one */
  boardId?: string;
  /** metric: columns (the default for a count) or a line (a trend) */
  form?: 'bars' | 'line';
  /** view: what is asked of the workspace, and a second thing shown under it */
  view?: ViewSpec;
  also?: ViewSpec;
  /** the sentence it was made from, kept so it can be said again differently */
  prompt?: string;
}
/** how one person has arranged their Home: their widgets, the order of its parts, the parts put away, and the
    lessons they have been through */
export interface HomeSetup { widgets: Widget[]; order: string[]; hidden: string[]; learned: string[] }

/* ---------- Ads: the ad account and the campaigns run from here (the shapes are in ads/types.ts) ---------- */
export type { AdAccount, Campaign, CampaignAd } from '@/ads/types';
import type { AdAccount, Campaign } from '@/ads/types';

/** a place in the product a conversation can be about */
export type Place = { kind: 'library'; id: string } | { kind: 'board'; id: string }
  /** Memory, at a level: the organization's key, a folder's id or a project's id */
  | { kind: 'memory'; key: string };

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
  /** what each person pinned, projects and conversations in one list, in the order they pinned them (person id →
      project and talk ids): a pin never changes anyone else's view */
  pins: Record<string, string[]>;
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
  /** the composition of a timeline once it has been edited (key = timeline id); until then it is read from its latest render */
  comps: Record<string, Composition>;
  /** what each project has learned (key = project id) */
  context: Record<string, ProjectContext>;
  /** the sections at the top of each space of the Library: key is `<workspace>:team` or `<workspace>:<person>` */
  spaceSections: Record<string, SpaceSection[]>;
  /** AVA dock open/closed, and the threads: a project's first conversation (key = project id), its other
      conversations (key = `<project id>/<chat id>`), and conversations that need no project (key = talk id) */
  avaOpen: boolean;
  ava: Record<string, AvaMessage[]>;
  /** the conversation that is open in each project (project id → chat id; none = the first) */
  chatAt?: Record<string, string>;
  /** conversations with AVA that are not (yet) projects, each person's own */
  talks: Talk[];
  /** boards of tasks; a card on one is a project (Project.task) */
  boards: Board[];
  /** each person's Home (person id → their widgets and arrangement) */
  home: Record<string, HomeSetup>;
  /** what the organization has connected (Context, Integrations) */
  connections: Connection[];
  /** campaigns prepared or launched from here, the sample ad account AVA reads, and the version of that sample */
  campaigns?: Campaign[];
  adAccount?: AdAccount;
  adsV?: number;
  /** the version of the sample lines Memory opens on (store.ts `withMemory` tops a saved demo up once) */
  memV?: number;
  /** every change to what a level knows, newest first: the history of Context */
  ctxLog?: ContextChange[];
  /** each run of a skill: how many times, when last and by whom (Home puts the ones used last first) */
  skillRuns?: Record<string, { n: number; at: string; by: string }>;
  /** the sections at the top of the Projects page, by workspace */
  /** notifications each person has read: everything up to a time, and single ones after it */
  seen?: Record<string, { at?: string; ids: string[]; unread?: string[] }>;
}
