import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import authService from '../../services/authService';
import platformService from '../../services/platformService';
import toast from 'react-hot-toast';

const PLATFORMS = [
  {
    key: 'leetcode',
    label: 'LeetCode',
    monogram: 'LC',
    iconText: 'text-yellow-400',
    iconBg: 'bg-yellow-500/15',
    accent: 'border-yellow-500/30',
    bg: 'bg-yellow-500/5',
    placeholder: 'LeetCode username or profile URL',
  },
  {
    key: 'codeforces',
    label: 'Codeforces',
    monogram: 'CF',
    iconText: 'text-blue-400',
    iconBg: 'bg-blue-500/15',
    accent: 'border-blue-500/30',
    bg: 'bg-blue-500/5',
    placeholder: 'Codeforces handle or profile URL',
  },
  {
    key: 'github',
    label: 'GitHub',
    monogram: 'GH',
    iconText: 'text-white',
    iconBg: 'bg-gray-700',
    accent: 'border-gray-500/30',
    bg: 'bg-gray-500/5',
    placeholder: 'GitHub username or profile URL',
  },
  {
    key: 'gfg',
    label: 'GeeksforGeeks',
    monogram: 'GFG',
    iconText: 'text-green-400',
    iconBg: 'bg-green-500/15',
    accent: 'border-green-500/30',
    bg: 'bg-green-500/5',
    placeholder: 'GeeksforGeeks username or profile URL',
  },
  {
    key: 'hackerrank',
    label: 'HackerRank',
    monogram: 'HR',
    iconText: 'text-white',
    iconBg: 'bg-teal-600/40',
    accent: 'border-teal-500/30',
    bg: 'bg-teal-500/5',
    placeholder: 'HackerRank username or profile URL',
  },
];

const platformByKey = (key) => PLATFORMS.find((p) => p.key === key);

const formatDate = (value) => {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
};

const formatLastSynced = (value) => {
  if (!value) return 'Never synced';
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} hr ago`;
  return `${Math.floor(diff / 86400000)} day(s) ago`;
};

const isStale = (profile) =>
  profile?.username && profile.lastSynced
    && Date.now() - new Date(profile.lastSynced).getTime() > 24 * 60 * 60 * 1000;

const difficultyColor = (difficulty) => {
  switch (difficulty) {
    case 'Easy': return 'text-green-400';
    case 'Medium': return 'text-yellow-400';
    case 'Hard': return 'text-red-400';
    default: return 'text-gray-500';
  }
};

const PlatformIcon = ({ platformKey }) => {
  const p = platformByKey(platformKey);
  if (platformKey === 'github') {
    return (
      <svg
        className={`w-7 h-7 ${p.iconText}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-4.82 0-2.22-1.7-3.87-4-5.06 0 0-.65-.12-2-.27 1.29-1.07 1.84-2.68 1.48-4.12-.62-2.5-.52-5.62-.52-8.55C9 7.25 9 4 9 4c-.23 0-.46 0-.68.11C6.21 4.81 2.82 6.54 1.42 8.9c-.23.25-.46.6-.46 1.06 0 2.81 2.11 5.24 5.15 5.88.09.33.19.59.19.92v2.88c0 .31.1.6.32.82.69.69 1.67 1.11 2.82 1.11 0 0 .69-.01 1.3-.13a4.44 4.44 0 0 0 2.34-.56c1.03.47 2.13.75 3.34.75.97 0 1.94-.18 2.89-.58a5.61 5.61 0 0 0 1.24-1.53 5 5 0 0 0-.04-.78c0-.51-.05-.96-.13-1.37 1.61-.4 2.73-1.42 3.06-3.07" />
      </svg>
    );
  }
  return (
    <div className={`w-9 h-9 ${p.iconBg} rounded-xl flex items-center justify-center font-bold text-sm ${p.iconText}`}>
      {p.monogram}
    </div>
  );
};

const statBox = ({ label, value, color }) => (
  <div className="text-center flex-1 min-w-[56px]">
    <p className={`text-2xl font-bold ${color}`}>{value}</p>
    <p className="text-gray-500 text-xs mt-0.5">{label}</p>
  </div>
);

const submissionRow = ({ title, difficulty, dateSolved }) => (
  <div className="flex items-center justify-between text-xs bg-gray-800/40 rounded-lg px-3 py-2">
    <div className="truncate flex-1 pr-2">{title}</div>
    <div className="flex items-center gap-2 min-w-0">
      <span className={`font-medium text-xs ${difficultyColor(difficulty)}`}>
        {difficulty || '-'}
      </span>
      <span className="text-gray-500 text-[10px]">{formatDate(dateSolved)}</span>
    </div>
  </div>
);

const CodingProfiles = ({ updateUser }) => {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState({});
  const [connectError, setConnectError] = useState({});
  const [drafts, setDrafts] = useState({});

  const profilesRef = useRef(profiles);
  useEffect(() => { profilesRef.current = profiles; }, [profiles]);

  const syncUser = async () => {
    try {
      const data = await authService.getProfile();
      updateUser(data.data);
    } catch {
      // Non-fatal: profile card data comes from its own API.
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await platformService.getPlatforms();
      setProfiles(Object.fromEntries(list.map((p) => [p.platform, p])));
      setConnectError({});
    } catch {
      toast.error('Failed to load coding profiles');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const refreshOne = useCallback(async (key, { silent = false } = {}) => {
    setBusy((prev) => ({ ...prev, [key]: 'refreshing' }));
    if (!silent) setConnectError((prev) => ({ ...prev, [key]: null }));
    try {
      const result = await platformService.refresh(key);
      setProfiles((prev) => ({ ...prev, [key]: result.profile }));
      if (!silent && result.importSummary?.imported > 0) {
        toast.success(`Imported ${result.importSummary.imported} new ${platformByKey(key).label} submissions`);
      } else if (!silent) {
        toast.success(`${platformByKey(key).label} refreshed`);
      }
    } catch (error) {
      const body = error.response?.data || {};
      if (body.profile) {
        setProfiles((prev) => ({ ...prev, [key]: body.profile }));
      }
      const message = body.message || 'Refresh failed. Your saved data is still shown.';
      if (!silent) toast.error(message);
    } finally {
      setBusy((prev) => ({ ...prev, [key]: null }));
    }
  }, []);

  // Auto-refresh profiles older than 24 hours on load.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (loading || cancelled) return;
      const now = Date.now();
      const stale = PLATFORMS.filter(({ key }) => {
        const p = profiles[key];
        return p?.username && p.lastSynced && now - new Date(p.lastSynced).getTime() > 24 * 60 * 60 * 1000;
      });
      if (stale.length === 0) return;
      await Promise.all(stale.map(({ key }) => refreshOne(key, { silent: true })));
    };
    run();
    return () => { cancelled = true; };
  }, [loading, profiles, refreshOne]);

  const handleConnect = async (key) => {
    const value = drafts[key];
    if (!value || !value.trim()) {
      toast.error('Enter a username or profile URL');
      return;
    }
    const p = platformByKey(key);
    setBusy((prev) => ({ ...prev, [key]: 'connect' }));
    setConnectError((prev) => ({ ...prev, [key]: null }));
    try {
      const result = await platformService.connect(key, value);
      setProfiles((prev) => ({ ...prev, [key]: result.profile }));
      setDrafts((prev) => ({ ...prev, [key]: '' }));
      setConnectError((prev) => ({ ...prev, [key]: null }));
      if (result.importSummary?.imported > 0) {
        toast.success(`Imported ${result.importSummary.imported} new ${p.label} submissions`);
      } else if (result.importSummary?.skipped > 0) {
        toast.success('Already up to date!');
      } else {
        toast.success(`Connected to ${p.label}`);
      }
      await syncUser();
    } catch (error) {
      const body = error.response?.data || {};
      if (body.profile) {
        setProfiles((prev) => ({ ...prev, [key]: body.profile }));
      }
      const message = body.message || 'Connect failed.';
      setConnectError((prev) => ({ ...prev, [key]: message }));
      toast.error(message);
    } finally {
      setBusy((prev) => ({ ...prev, [key]: null }));
    }
  };

  const handleRefresh = async (key) => {
    await refreshOne(key, { silent: false });
  };

  const handleDisconnect = async (key) => {
    const p = platformByKey(key);
    if (!window.confirm(`Disconnect from ${p.label}? Your saved problems will remain.`)) return;
    setBusy((prev) => ({ ...prev, [key]: 'disconnect' }));
    try {
      await platformService.disconnect(key);
      setProfiles((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setConnectError((prev) => ({ ...prev, [key]: null }));
      await syncUser();
      toast.success(`Disconnected from ${p.label}`);
    } catch (error) {
      setConnectError((prev) => ({ ...prev, [key]: error.response?.data?.message || 'Disconnect failed' }));
      toast.error(error.response?.data?.message || 'Disconnect failed');
    } finally {
      setBusy((prev) => ({ ...prev, [key]: null }));
    }
  };

  const keyBusy = (key) => busy[key] === 'connect' || busy[key] === 'refreshing' || busy[key] === 'disconnect';

  const actionButtons = (key, profile) => {
    const busyState = busy[key];
    const isLoading = busyState === 'connect' || busyState === 'refreshing' || busyState === 'disconnect';

    return (
      <div className="flex flex-wrap gap-2 mt-3">
        {profile?.url && (
          <a
            href={profile.url}
            target="_blank"
            rel="noreferrer"
            className="flex-1 sm:flex-auto items-center gap-1.5 text-xs bg-gray-800
                       hover:bg-gray-700 text-gray-300 px-3 py-2 rounded-lg transition"
          >
            Open -
          </a>
        )}
        <button
          onClick={() => handleRefresh(key)}
          disabled={isLoading}
          className={`flex-1 sm:flex-auto items-center gap-1.5 text-xs bg-gray-800 hover:bg-gray-700
                     text-gray-300 px-3 py-2 rounded-lg transition disabled:opacity-50`}
        >
          {isLoading ? (
            <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
          ) : null}
          Refresh
        </button>
        <button
          onClick={() => handleDisconnect(key)}
          disabled={isLoading}
          className="flex-1 sm:flex-auto items-center gap-1.5 text-xs bg-red-900/30 border border-red-500/30
                     hover:bg-red-900/20 text-red-400 px-3 py-2 rounded-lg transition disabled:opacity-50"
        >
          Disconnect
        </button>
      </div>
    );
  };

  const leetCodeContent = (profile) => {
    const data = profile.data || {};
    const solved = data.solved || { easy: 0, medium: 0, hard: 0, total: 0 };
    const ranking = data.ranking;
    const recent = Array.isArray(data.recentSubmissions) ? data.recentSubmissions.slice(0, 6) : [];

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Easy', value: solved.easy, color: 'text-green-400' },
            { label: 'Medium', value: solved.medium, color: 'text-yellow-400' },
            { label: 'Hard', value: solved.hard, color: 'text-red-400' },
          ].map((s) => statBox({ ...s, color: s.color }))}
          {statBox({ label: 'Total', value: solved.total, color: 'text-white' })}
        </div>

        {ranking && (
          <p className="text-gray-400 text-xs mt-0.5">
            Contest rating: {ranking.rating ?? '-'} &middot;
            Global rank: {ranking.globalRanking ?? ranking.ranking ?? '-'} &middot;
            Top {ranking.topPercentage ?? '-'}%
          </p>
        )}

        <p className="text-gray-400 text-xs font-medium mb-1">Recent accepted submissions</p>
        {recent.length > 0 ? (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {recent.map((sub) => submissionRow(sub))}
          </div>
        ) : (
          <p className="text-gray-500 text-xs italic">No recent submissions found.</p>
        )}

        {data.importedRecent > 0 && (
          <p className="text-green-400 text-xs">{data.importedRecent} new problems imported this sync.</p>
        )}

        <div className="bg-yellow-100 border border-yellow-300 rounded-lg p-3 text-xs text-yellow-900 leading-relaxed">
          Only recent accepted submissions are imported automatically - LeetCode does not expose a full public solved list.
          Add older problems manually on the Problems page.
        </div>
      </div>
    );
  };

  const codeforcesContent = (profile) => {
    const data = profile.data || {};
    const recent = Array.isArray(data.recentAccepted) ? data.recentAccepted.slice(0, 6) : [];

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-gray-500 text-xs">Rating</span>
          <span className="text-2xl font-bold text-white">{data.rating ?? '-'}</span>
          <span className="text-xs font-medium text-gray-400">Max {data.maxRating ?? '-'}</span>
        </div>
        <p className="text-gray-400 text-xs">
          Rank: {data.rank ?? '-'} &middot; Max: {data.maxRank ?? '-'}
        </p>
        <p className="text-gray-400 text-xs mt-1">
          Accepted submissions: {data.acceptedCount ?? 0}
        </p>

        <p className="text-gray-400 text-xs font-medium mb-1">Recent accepted submissions</p>
        {recent.length > 0 ? (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {recent.map((sub) => (
              <div
                key={sub.problemId || sub.title}
                className="flex items-center justify-between text-xs bg-gray-800/40 rounded-lg px-3 py-2"
              >
                <div className="truncate flex-1 pr-2">{sub.title}</div>
                <span className="text-gray-500 text-[10px]">{formatDate(sub.dateSolved)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-gray-500 text-xs italic">No accepted submissions found.</p>
        )}
      </div>
    );
  };

  const githubContent = (profile) => {
    const data = profile.data || {};

    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          {data.avatarUrl && (
            <img
              src={data.avatarUrl}
              alt="avatar"
              className="w-10 h-10 rounded-full border border-gray-700"
            />
          )}
          <div>
            <p className="text-white font-medium">{data.name || data.login}</p>
            <p className="text-gray-500 text-xs">@{data.login}</p>
          </div>
        </div>
        {data.bio && <p className="text-gray-400 text-xs">{data.bio}</p>}
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: 'Followers', value: data.followers },
            { label: 'Following', value: data.following },
            { label: 'Public repos', value: data.publicRepos },
          ].map((s) => statBox({ ...s, color: 'text-white' }))}
        </div>
        <p className="text-gray-400 text-xs">
          Joined {formatDate(data.createdAt)}
        </p>
        {data.repos?.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-gray-400 text-xs font-medium mb-1">Top repositories</p>
            {data.repos.slice(0, 4).map((repo) => (
              <div key={repo.name} className="flex items-center justify-between text-xs bg-gray-800/40 rounded-lg px-3 py-2">
                <div className="truncate flex-1 pr-2">{repo.name}</div>
                <div className="flex items-center gap-2 min-w-0">
                  {repo.stars > 0 && (
                    <span className="text-gray-500 text-[10px]">â­ {repo.stars}</span>
                  )}
                  {repo.language && (
                    <span className="text-gray-600 text-[10px]">{repo.language}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const linkOnlyContent = () => {
    return (
      <div className="space-y-3">
        <p className="text-gray-400 text-xs">
          Profile link saved. Public metrics are not available from a reliable public source,
          so no stats are shown (no fake data is used).
        </p>
      </div>
    );
  };

  const gfgContent = (profile) => {
    const data = profile.data || {};
    if (!data.available) return linkOnlyContent();
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {data.totalSolved != null && statBox({ label: 'Problems Solved', value: data.totalSolved, color: 'text-white' })}
          {data.codingScore != null && statBox({ label: 'Coding Score', value: data.codingScore, color: 'text-white' })}
        </div>
        {data.difficulty ? (
          <div className="grid grid-cols-3 gap-2">
            {['easy', 'medium', 'hard'].map((d) => statBox({
              label: d[0].toUpperCase() + d.slice(1),
              value: data.difficulty[d] ?? 0,
              color: 'text-white',
            }))}
          </div>
        ) : (
          <p className="text-gray-500 text-xs italic">
            Difficulty breakdown is not exposed by the public GeeksforGeeks profile page today.
          </p>
        )}
      </div>
    );
  };

  const hackerrankContent = (profile) => {
    const data = profile.data || {};
    if (!data.available) return linkOnlyContent();
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {data.totalStars != null && statBox({ label: 'Total Stars', value: data.totalStars, color: 'text-white' })}
          {data.solved != null && statBox({ label: 'Problems Solved', value: data.solved, color: 'text-white' })}
        </div>
        {data.badges?.length > 0 && (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {data.badges.map((badge) => (
              <div key={badge.name}
                className="flex items-center justify-between text-xs bg-gray-800/40 rounded-lg px-3 py-2">
                <div className="truncate flex-1 pr-2">{badge.name}</div>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-gray-500 text-[10px]">{badge.stars}/{badge.totalStars} stars</span>
                  <span className="text-gray-500 text-[10px]">solved: {badge.solved}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderCardContent = (key, profile) => {
    switch (key) {
      case 'leetcode': return leetCodeContent(profile);
      case 'codeforces': return codeforcesContent(profile);
      case 'github': return githubContent(profile);
      case 'gfg': return gfgContent(profile);
      case 'hackerrank': return hackerrankContent(profile);
      default: return null;
    }
  };

  const renderCard = (key) => {
    const p = platformByKey(key);
    const profile = profiles[key];
    const connected = !!profile?.username;
    const error = connected ? profile.error : connectError[key];
    const draft = drafts[key] || '';

    return (
      <div
        key={key}
        className={`border rounded-2xl p-4 transition ${connected ? p.accent + ' ' + p.bg : 'border-gray-800 bg-gray-800/30'}`}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <PlatformIcon platformKey={key} />
            <div>
              <p className={`text-sm font-medium ${connected ? p.iconText : 'text-gray-400'}`}>
                {p.label}
              </p>
              {connected && (
                <p className="text-gray-500 text-xs mt-0.5">
                  @{profile.username}
                </p>
              )}
              {!connected && (
                <p className="text-gray-600 text-xs mt-0.5">Not connected</p>
              )}
            </div>
          </div>

        </div>

        {/* Loading / Connect input */}
        {loading && !connected ? (
          <div className="flex items-center justify-center h-24">
            <div className="w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !connected ? (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [key]: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && !keyBusy(key) && handleConnect(key)}
                placeholder={p.placeholder}
                className="flex-1 bg-gray-800 border border-gray-700 text-white rounded-xl
                           px-4 py-2.5 text-sm placeholder-gray-500 focus:outline-none focus:border-yellow-500 transition"
              />
              <button
                onClick={() => handleConnect(key)}
                disabled={keyBusy(key) || !draft.trim()}
                className={`text-xs bg-yellow-500 hover:bg-yellow-400 disabled:opacity-50 disabled:cursor-not-allowed
                           text-black font-semibold px-4 py-2.5 rounded-lg transition whitespace-nowrap`}
              >
                {busy[key] === 'connect' ? 'Connecting...' : 'Connect'}
              </button>
            </div>
            {connectError[key] && (
              <p className="text-red-400 text-xs">{connectError[key]}</p>
            )}
          </div>
        ) : (
          <>
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 text-xs text-red-300/90 leading-relaxed">
                {error}
              </div>
            )}
            {renderCardContent(key, profile)}
            <div className="flex items-center justify-between mt-3">
              <p className="text-gray-500 text-xs flex items-center gap-1">
                Last synced: {formatLastSynced(profile.lastSynced)}
                {isStale(profile) && (
                  <span className="text-amber-400 text-xs">refreshing automatically</span>
                )}
              </p>
            </div>
            {actionButtons(key, profile)}
            {key === 'leetcode' && (
              <button
                onClick={() => navigate('/problems')}
                className="w-full mt-2 text-xs text-yellow-400 hover:text-yellow-300 underline underline-offset-4 transition"
              >
                * Add older problem manually
              </button>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-white font-semibold text-lg">ðŸ–¥ï¸ Coding Profiles</h3>
          <p className="text-gray-500 text-xs mt-0.5">
            Enter a username or profile URL and click Connect. Data is fetched publicly from the backend - no session cookie needed.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {PLATFORMS.map((p) => renderCard(p.key))}
      </div>
    </div>
  );
};

export default CodingProfiles;






