async function getJson(path) {
  // 관리자가 올린 직후에도 최신 목록을 받도록 캐시를 우회한다.
  const r = await fetch(`${path}?v=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${path} 를 불러오지 못했습니다 (${r.status})`);
  return r.json();
}

export async function loadStore() {
  const [tracks, artists] = await Promise.all([getJson('data/tracks.json'), getJson('data/artists.json')]);
  return new Store(tracks, artists);
}

class Store {
  constructor(tracks, artists) {
    this.artists = [...artists].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    this.artistMap = new Map(artists.map((a) => [a.id, a]));
    this.tracks = tracks
      .map((t) => ({ ...t, artists: Array.isArray(t.artists) ? t.artists : [] }))
      .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || b.year - a.year);
    this.trackMap = new Map(this.tracks.map((t) => [t.id, t]));
    this.years = [...new Set(this.tracks.map((t) => t.year))].sort((a, b) => b - a);
  }

  track(id) { return this.trackMap.get(id) ?? null; }
  artist(id) { return this.artistMap.get(id) ?? null; }
  artistsOf(track) { return track.artists.map((id) => this.artistMap.get(id)).filter(Boolean); }
  recent(n = 10) { return this.tracks.slice(0, n); }
  byArtist(id) { return this.tracks.filter((t) => t.artists.includes(id)); }
  byYear(y) { return this.tracks.filter((t) => String(t.year) === String(y)); }
  artistsInYear(y) {
    const ids = new Set(this.byYear(y).flatMap((t) => t.artists));
    return this.artists.filter((a) => ids.has(a.id));
  }

  search(q) {
    const s = q.trim().toLowerCase();
    if (!s) return { tracks: [], artists: [] };
    const artists = this.artists.filter((a) => a.name.toLowerCase().includes(s));
    const tracks = this.tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(s) ||
        String(t.year) === s ||
        this.artistsOf(t).some((a) => a.name.toLowerCase().includes(s)),
    );
    return { tracks, artists };
  }
}
