import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

const bytea = customType<{ data: string }>({
  dataType() {
    return "bytea";
  },
});

const ts = (name: string) => timestamp(name, { withTimezone: true });

/** Jednoduché nastavení aplikace (klíč → JSON hodnota). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export type ExamInfo = {
  durationMin?: number;
  passPercent?: number;
  maxPoints?: number;
  format?: string;
  allowedAids?: string;
  notes?: string;
};

export type LiteratureItem = { title: string; kind: "povinná" | "doporučená" | "zákon" | "jiná"; note?: string };

export const subjects = pgTable("subjects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull().default(""),
  emoji: text("emoji").notNull().default("📘"),
  color: text("color").notNull().default("indigo"),
  examDate: date("exam_date"),
  examInfo: jsonb("exam_info").$type<ExamInfo>().notNull().default({}),
  literature: jsonb("literature").$type<LiteratureItem[]>().notNull().default([]),
  description: text("description").notNull().default(""),
  archived: boolean("archived").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sections = pgTable(
  "sections",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    number: text("number").notNull().default(""),
    title: text("title").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("sections_subject_idx").on(t.subjectId)],
);

export const TOPIC_STATUSES = ["new", "reading", "learned", "mastered"] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

export const topics = pgTable(
  "topics",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    sectionId: integer("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** Doplňující popis ze sylabu (podtémata, zákony…). */
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    status: text("status").$type<TopicStatus>().notNull().default("new"),
    /** Sebehodnocení 0 (nevím) – 5 (umím na jedničku). */
    confidence: integer("confidence").notNull().default(0),
    notes: text("notes").notNull().default(""),
    notesUpdatedAt: ts("notes_updated_at"),
    /** Kdy se má téma znovu zopakovat (spaced repetition na úrovni témat). */
    reviewDue: ts("review_due"),
    lastStudiedAt: ts("last_studied_at"),
    starred: boolean("starred").notNull().default(false),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("topics_subject_idx").on(t.subjectId), index("topics_section_idx").on(t.sectionId)],
);

export const BOOK_KINDS = ["book", "law", "notes", "other"] as const;
export type BookKind = (typeof BOOK_KINDS)[number];

export const books = pgTable("books", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  author: text("author").notNull().default(""),
  kind: text("kind").$type<BookKind>().notNull().default("book"),
  fileName: text("file_name").notNull().default(""),
  /** Ke které položce literatury ze sylabu materiál patří (přesný název položky); null = podpůrný materiál. */
  syllabusItem: text("syllabus_item"),
  pageCount: integer("page_count").notNull().default(0),
  /** Kolik stran se už nahrálo (při nahrávání po dávkách). */
  pagesIndexed: integer("pages_indexed").notNull().default(0),
  emptyPages: integer("empty_pages").notNull().default(0),
  charCount: integer("char_count").notNull().default(0),
  status: text("status").$type<"uploading" | "ready">().notNull().default("uploading"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const bookPages = pgTable(
  "book_pages",
  {
    id: serial("id").primaryKey(),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    pageNo: integer("page_no").notNull(),
    /** Číslo strany tak, jak je vytištěné v knize (např. „xii“ nebo „154“). */
    label: text("label").notNull().default(""),
    text: text("text").notNull(),
    /** Normalizovaný text (malá písmena bez diakritiky) – stejně dlouhý jako `text`. */
    searchText: text("search_text").notNull(),
    tsv: tsvector("tsv").generatedAlwaysAs(sql`to_tsvector('simple', search_text)`),
  },
  (t) => [
    uniqueIndex("book_pages_book_page_idx").on(t.bookId, t.pageNo),
    index("book_pages_tsv_idx").using("gin", t.tsv),
  ],
);

/**
 * Originální soubor materiálu (PDF, sken, Word…), aby si ho šlo otevřít.
 * Ukládá se po částech (~2 MB) – kvůli limitu velikosti požadavku na Vercelu.
 */
export const bookFiles = pgTable("book_files", {
  id: serial("id").primaryKey(),
  bookId: integer("book_id")
    .notNull()
    .unique()
    .references(() => books.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  chunkCount: integer("chunk_count").notNull(),
  complete: boolean("complete").notNull().default(false),
  /** Kolik stran se přečetlo pomocí AI (OCR). */
  ocrPages: integer("ocr_pages").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Data souboru – čte/zapisuje se jako base64 přes SQL (encode/decode), stejně v PGlite i Neonu. */
export const bookFileChunks = pgTable(
  "book_file_chunks",
  {
    fileId: integer("file_id")
      .notNull()
      .references(() => bookFiles.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    data: bytea("data").notNull(),
  },
  (t) => [uniqueIndex("book_file_chunks_file_idx").on(t.fileId, t.idx)],
);

/** Ručně připnuté pasáže k tématu („kde to najdu v knize“). */
export const topicRefs = pgTable(
  "topic_refs",
  {
    id: serial("id").primaryKey(),
    topicId: integer("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    bookId: integer("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    pageFrom: integer("page_from").notNull(),
    pageTo: integer("page_to").notNull(),
    note: text("note").notNull().default(""),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("topic_refs_topic_idx").on(t.topicId)],
);

export type Citation = { bookId: number; page: number; label: string; title: string };

export const flashcards = pgTable(
  "flashcards",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
    front: text("front").notNull(),
    back: text("back").notNull(),
    source: text("source").$type<"manual" | "ai">().notNull().default("manual"),
    citation: jsonb("citation").$type<Citation | null>(),
    // --- SRS (SM-2 varianta) ---
    due: ts("due").notNull().defaultNow(),
    intervalDays: real("interval_days").notNull().default(0),
    ease: real("ease").notNull().default(2.5),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReviewedAt: ts("last_reviewed_at"),
    suspended: boolean("suspended").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("flashcards_subject_due_idx").on(t.subjectId, t.due), index("flashcards_topic_idx").on(t.topicId)],
);

export const cardReviews = pgTable(
  "card_reviews",
  {
    id: serial("id").primaryKey(),
    cardId: integer("card_id")
      .notNull()
      .references(() => flashcards.id, { onDelete: "cascade" }),
    subjectId: integer("subject_id").notNull(),
    grade: integer("grade").notNull(),
    reviewedAt: ts("reviewed_at").notNull().defaultNow(),
  },
  (t) => [index("card_reviews_at_idx").on(t.reviewedAt)],
);

export const questions = pgTable(
  "questions",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
    stem: text("stem").notNull(),
    options: jsonb("options").$type<string[]>().notNull(),
    correct: integer("correct").notNull(),
    explanation: text("explanation").notNull().default(""),
    /** Kde je to upraveno, např. „§ 1724 OZ“. */
    lawRef: text("law_ref").notNull().default(""),
    citation: jsonb("citation").$type<Citation | null>(),
    source: text("source").$type<"manual" | "ai">().notNull().default("ai"),
    flagged: boolean("flagged").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("questions_subject_idx").on(t.subjectId), index("questions_topic_idx").on(t.topicId)],
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    mode: text("mode").$type<"practice" | "exam" | "mistakes">().notNull(),
    title: text("title").notNull().default(""),
    questionIds: jsonb("question_ids").$type<number[]>().notNull(),
    timeLimitSec: integer("time_limit_sec"),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    score: integer("score"),
    total: integer("total").notNull(),
  },
  (t) => [index("quiz_attempts_subject_idx").on(t.subjectId)],
);

export const quizAnswers = pgTable(
  "quiz_answers",
  {
    id: serial("id").primaryKey(),
    attemptId: integer("attempt_id")
      .notNull()
      .references(() => quizAttempts.id, { onDelete: "cascade" }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    chosen: integer("chosen"),
    isCorrect: boolean("is_correct").notNull(),
    answeredAt: ts("answered_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("quiz_answers_attempt_q_idx").on(t.attemptId, t.questionId),
    index("quiz_answers_question_idx").on(t.questionId),
  ],
);

export const SESSION_KINDS = ["focus", "reading", "cards", "quiz", "manual"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const studySessions = pgTable(
  "study_sessions",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id").references(() => subjects.id, { onDelete: "set null" }),
    topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
    kind: text("kind").$type<SessionKind>().notNull(),
    minutes: real("minutes").notNull(),
    note: text("note").notNull().default(""),
    startedAt: ts("started_at").notNull().defaultNow(),
  },
  (t) => [index("study_sessions_started_idx").on(t.startedAt)],
);

export const chats = pgTable("chats", {
  id: serial("id").primaryKey(),
  subjectId: integer("subject_id").references(() => subjects.id, { onDelete: "set null" }),
  topicId: integer("topic_id").references(() => topics.id, { onDelete: "set null" }),
  title: text("title").notNull().default("Nový rozhovor"),
  /** Na které dokumenty je rozhovor omezený (null / [] = celá knihovna). */
  bookIds: jsonb("book_ids").$type<number[]>(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type ChatSource = {
  n: number;
  kind: "book" | "notes";
  bookId?: number;
  topicId?: number;
  page?: number;
  label?: string;
  title: string;
  excerpt: string;
};

/** Část odpovědi: text a čísla zdrojů, na které odkazuje. */
export type ChatSegment = { text: string; refs: number[] };

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    chatId: integer("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    /** Čistý text (pro uživatele i pro další kola konverzace). */
    text: text("text").notNull(),
    segments: jsonb("segments").$type<ChatSegment[] | null>(),
    sources: jsonb("sources").$type<ChatSource[] | null>(),
    searches: jsonb("searches").$type<string[] | null>(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("chat_messages_chat_idx").on(t.chatId)],
);
