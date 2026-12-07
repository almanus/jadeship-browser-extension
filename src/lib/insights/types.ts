/** Shared shapes for the item sidebar (Reddit mentions + FindQC snapshots). */

export type ItemRef = {
  /** taobao | tmall | weidian | 1688 */
  marketplace: string;
  id: string;
};

export type Mention = {
  id: string;
  kind: 'post' | 'comment';
  title?: string;
  text: string;
  subreddit: string;
  author: string;
  score: number;
  /** epoch ms */
  created: number;
  permalink: string;
  numComments?: number;
  thumbnail?: string;
  /** the link a post points to (for link posts) */
  linkUrl?: string;
  /** QC photos / videos attached to the post */
  media?: MediaRef[];
  /** reddit = live reddit search, archive = PullPush archive, findqc = FindQC "karma" (Reddit-sourced) */
  source: 'reddit' | 'archive' | 'findqc';
};

export type MediaRef = { type: 'image' | 'video'; url: string; thumb?: string };

/** One QC photo or video, from any source. */
export type QcMedia = MediaRef & {
  /** where clicking takes you */
  link: string;
  /** epoch ms, when known */
  t?: number;
  source: 'reddit' | 'findqc' | 'uufinds';
  label?: string;
};

export type MentionResult = {
  mentions: Mention[];
  fetchedAt: number;
  errors: string[];
};

export type OutfitIdea = { style: string; pieces: { slot: string; name: string }[] };

/** What Almanus remembers from a FindQC item page you opened yourself. */
export type FindqcSnapshot = {
  key: string;
  mallType: string;
  id: string;
  url: string;
  title?: string;
  price?: string;
  seller?: { name: string; rating?: string; platform?: string };
  intelligence?: string;
  tags: string[];
  review?: { rating?: string; count?: string; text?: string };
  premiumQcCount?: number;
  avgDispatchDays?: number;
  avgTransitDays?: number;
  qcImages: string[];
  /** QC photos with the date FindQC shows (from the image path or the "2 weeks ago" label) */
  qcDated?: { url: string; t?: number; label?: string }[];
  /** FindQC "Karma" = Reddit reviews/posts it found about this item */
  karma?: number;
  karmaMentions?: Mention[];
  karmaUrl?: string;
  outfits: OutfitIdea[];
  savedAt: number;
};

export type FindqcSellerSnapshot = {
  name: string;
  url: string;
  rating?: string;
  intelligence?: string;
  savedAt: number;
};

export type InsightsRequest = {
  type: 'alm:insights';
  item: ItemRef | null;
  seller?: string;
  force?: boolean;
};

export type InsightsResponse = {
  item: MentionResult | null;
  seller: MentionResult | null;
  findqc: FindqcSnapshot | null;
  findqcSeller: FindqcSellerSnapshot | null;
  /** QC photos + videos from Reddit posts, FindQC and UUFinds, newest first */
  media?: QcMedia[];
  /** QC photo count / link on the user's chosen QC site, when known */
  qcMore?: { photos?: number; videos?: number; uufindsId?: string };
  error?: string;
};
