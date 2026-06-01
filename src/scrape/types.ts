export interface ScrapedMedia {
  type: 'image' | 'video';
  url: string;
  /** Local file path if the media was downloaded. */
  localPath?: string;
}

export interface ScrapedComment {
  authorName: string | null;
  authorUrl: string | null;
  text: string;
  /** Best-effort human-readable timestamp string as shown by Facebook. */
  timestamp: string | null;
}

export interface ScrapedPost {
  url: string;
  /** Facebook's numeric post / permalink id, parsed from the URL when possible. */
  fbPostId: string | null;
  groupId: string | null;
  authorName: string | null;
  authorUrl: string | null;
  text: string;
  timestamp: string | null;
  reactionsText: string | null;
  media: ScrapedMedia[];
  comments: ScrapedComment[];
  /** ISO timestamp of when we scraped it. */
  scrapedAt: string;
}
