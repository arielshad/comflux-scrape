export interface ParsedFbUrl {
  fbPostId: string | null;
  groupId: string | null;
}

/**
 * Best-effort parse of a Facebook post URL to extract the post id and, when the
 * post lives in a group, the group id/slug. Handles the common shapes:
 *   /groups/<group>/permalink/<id>/
 *   /groups/<group>/posts/<id>/
 *   /<user>/posts/<id>
 *   /permalink.php?story_fbid=<id>&id=<owner>
 */
export function parseFbUrl(raw: string): ParsedFbUrl {
  let fbPostId: string | null = null;
  let groupId: string | null = null;

  try {
    const u = new URL(raw);

    const group = u.pathname.match(/\/groups\/([^/]+)/);
    if (group) groupId = decodeURIComponent(group[1]);

    const perma = u.pathname.match(/\/(?:permalink|posts)\/([0-9]+)/);
    if (perma) fbPostId = perma[1];

    if (!fbPostId) {
      const story = u.searchParams.get('story_fbid');
      if (story) fbPostId = story;
    }
  } catch {
    // not a valid URL — leave both null
  }

  return { fbPostId, groupId };
}

/** Normalise so we always hit www and drop the trailing fragment. */
export function normalizeFbUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = '';
    if (u.hostname === 'm.facebook.com' || u.hostname === 'mbasic.facebook.com') {
      u.hostname = 'www.facebook.com';
    }
    return u.toString();
  } catch {
    return raw;
  }
}

export function isFacebookUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return /(^|\.)facebook\.com$/.test(u.hostname);
  } catch {
    return false;
  }
}
