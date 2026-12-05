import React, { useState } from 'react';
import { LogIn, Music2, Play, Radio, Send, Share2, Users, XCircle } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { JamMessage, JamRoom, Track } from '../types/music';

interface JamRoomViewProps {
  user: User | null;
  activeRoom: JamRoom | null;
  messages: JamMessage[];
  catalog: Track[];
  currentTrack: Track;
  onSignIn: () => void;
  onCreateRoom: (title: string) => Promise<void>;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onEndRoom: () => Promise<void>;
  onSendMessage: (text: string, trackId?: string) => Promise<void>;
  onHostSelectTrack: (trackId: string) => void;
  onShareRoom: (room: JamRoom) => void;
}

export const JamRoomView: React.FC<JamRoomViewProps> = ({
  user,
  activeRoom,
  messages,
  catalog,
  currentTrack,
  onSignIn,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onEndRoom,
  onSendMessage,
  onHostSelectTrack,
  onShareRoom,
}) => {
  const [roomTitle, setRoomTitle] = useState('Late Night Vinyl Session');
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trackMap = React.useMemo(() => new Map(catalog.map((t) => [t.id, t])), [catalog]);
  const isHost = Boolean(user && activeRoom && activeRoom.hostId === user.uid);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto py-12 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-[#fa243c]/15 text-[#fa243c] flex items-center justify-center mx-auto">
          <Radio className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-display font-bold">APU Jam · Listen Together</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Host synchronized listening rooms, share invite codes with friends, queue tracks together, and stay in lockstep across desktop and mobile.
          </p>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          className="min-h-[46px] px-6 rounded-xl bg-[#fa243c] text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#e11d38] transition-colors"
        >
          <LogIn className="w-4 h-4" />
          Sign in with Google to Start a Jam
        </button>
      </div>
    );
  }

  if (!activeRoom) {
    return (
      <div className="space-y-8 pb-8">
        <div>
          <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
            APU Jam · Listen With Friends
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Real-time synchronized playback rooms inspired by LastWave Jam. Start a session or enter a friend’s room code.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              setCreating(true);
              try {
                await onCreateRoom(roomTitle.trim() || 'APU Listening Room');
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to create Jam room.');
              } finally {
                setCreating(false);
              }
            }}
            className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5"
          >
            <div className="space-y-1">
              <h3 className="text-lg font-display font-semibold">Host a New Listening Room</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Starts synced with your current track: {currentTrack.title}
              </p>
            </div>
            <input
              type="text"
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              maxLength={80}
              placeholder="Room title..."
              className="w-full min-h-[46px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm focus:outline-none focus:border-[#fa243c]"
            />
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[46px] rounded-xl bg-[#fa243c] text-white font-semibold text-sm hover:bg-[#e11d38] disabled:opacity-50 transition-colors"
            >
              {creating ? 'Creating Room...' : 'Start Live Jam Room'}
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = joinCode.trim().toUpperCase();
              if (!clean) return;
              const normalized = clean.startsWith('JAM-') ? clean : `JAM-${clean}`;
              onJoinRoom(normalized);
            }}
            className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 space-y-5"
          >
            <div className="space-y-1">
              <h3 className="text-lg font-display font-semibold">Join a Friend’s Session</h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Enter the 6-character code (for example JAM-4K9W2P) to synchronize playback immediately.
              </p>
            </div>
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              maxLength={16}
              placeholder="JAM-XXXXXX"
              className="w-full min-h-[46px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-[#fa243c]"
            />
            <button
              type="submit"
              disabled={!joinCode.trim()}
              className="w-full min-h-[46px] rounded-xl bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 font-semibold text-sm hover:opacity-90 disabled:opacity-40 transition-opacity"
            >
              Join Listening Room
            </button>
          </form>
        </div>
      </div>
    );
  }

  const roomTrack = trackMap.get(activeRoom.currentTrackId) ?? currentTrack;

  return (
    <div className="space-y-6 pb-8">
      <div className="rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src={roomTrack.coverUrl}
            alt={roomTrack.title}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-mono text-[#fa233b] dark:text-[#ff375f]">
              {activeRoom.roomId} · {activeRoom.status === 'active' ? 'Live Sync' : 'Session Ended'} · Host: {activeRoom.hostName}
            </p>
            <h2 className="text-xl font-display font-bold truncate mt-0.5">{activeRoom.title}</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
              Playing: {roomTrack.title} — {roomTrack.artist}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onShareRoom(activeRoom)}
            className="min-h-[42px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-1.5 hover:bg-[#e11d38] transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            Invite Friends
          </button>
          {isHost && activeRoom.status === 'active' ? (
            <button
              type="button"
              onClick={() => void onEndRoom()}
              className="min-h-[42px] px-4 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-semibold flex items-center gap-1.5 hover:bg-red-500/10 transition-colors whitespace-nowrap"
            >
              <XCircle className="w-4 h-4" />
              End Room
            </button>
          ) : (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="min-h-[42px] px-4 rounded-xl border border-zinc-200 dark:border-white/10 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              Leave Room
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live Room Chat & Track Requests */}
        <section className="lg:col-span-7 rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] flex flex-col h-[420px]">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#fa243c]" />
              <h3 className="font-display font-semibold text-sm">Session Chat & Track Drops</h3>
            </div>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {messages.length} messages
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {messages.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-12">
                Share the room code with friends or drop a note below to kick off the session.
              </p>
            ) : (
              messages.map((m) => {
                const suggested = m.trackId ? trackMap.get(m.trackId) : undefined;
                return (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-zinc-100/80 dark:bg-white/[0.04] px-4 py-3 space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-[#fa233b] dark:text-[#ff375f]">
                      {m.senderName}
                    </p>
                    <p className="text-sm leading-relaxed">{m.text}</p>
                    {suggested && (
                      <div className="flex items-center justify-between gap-3 pt-1.5 mt-1.5 border-t border-zinc-200/70 dark:border-white/10">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          Suggested: {suggested.title} — {suggested.artist}
                        </span>
                        {isHost && activeRoom.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => onHostSelectTrack(suggested.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#fa243c] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            Play Now
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!chatText.trim()) return;
              const txt = chatText.trim();
              setChatText('');
              await onSendMessage(txt);
            }}
            className="p-3 border-t border-zinc-200 dark:border-white/10 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={220}
              disabled={activeRoom.status !== 'active'}
              placeholder="Send a message to the room..."
              className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-sm focus:outline-none focus:border-[#fa243c]"
            />
            <button
              type="submit"
              disabled={!chatText.trim() || activeRoom.status !== 'active'}
              className="min-h-[42px] px-4 rounded-xl bg-[#fa243c] text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Send
            </button>
          </form>
        </section>

        {/* Queue / Suggest Tracks for Room */}
        <section className="lg:col-span-5 rounded-3xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1c1c1e] flex flex-col h-[420px]">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-white/10 flex items-center gap-2">
            <Music2 className="w-4 h-4 text-[#fa243c]" />
            <h3 className="font-display font-semibold text-sm">
              {isHost ? 'Switch Room Track' : 'Suggest a Track to Host'}
            </h3>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {catalog.slice(0, 10).map((t) => (
              <div
                key={t.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={t.coverUrl}
                    alt={t.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{t.title}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{t.artist}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={activeRoom.status !== 'active'}
                  onClick={() => {
                    if (isHost) {
                      onHostSelectTrack(t.id);
                    } else {
                      void onSendMessage(`Let's play "${t.title}" next!`, t.id);
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-medium hover:border-[#fa243c]/60 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  {isHost ? 'Play' : 'Suggest'}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
