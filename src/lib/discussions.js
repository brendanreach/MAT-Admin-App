import { supabase } from './supabase.js'
import { compressCarouselImage } from './homeCarousel.js'
import { TOURNAMENT_POSTER_BUCKET } from './tournamentPosters.js'

export const DISCUSSION_IMAGE_BUCKET = 'discussion-images'

const SIGNED_URL_SECONDS = 12 * 60 * 60

export const DISCUSSIONS_SETUP_HINT =
  'Discussion images and the General chat need a database update first. Run supabase/discussions-general-chat.sql in the Supabase SQL editor, then try again.'

async function signPaths(bucket, paths) {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrls(paths, SIGNED_URL_SECONDS)
  if (error) console.error(`Could not load images from ${bucket}:`, error.message)
  return Object.fromEntries(
    (data || []).filter((item) => item.signedUrl).map((item) => [item.path, item.signedUrl]),
  )
}

// Adds image_url to each topic: its own image if one was uploaded, otherwise
// the poster of the tournament it was created for (if that has one).
export async function attachTopicImages(topics) {
  const tournamentIds = [
    ...new Set(topics.filter((t) => !t.image_path && t.tournament_id).map((t) => t.tournament_id)),
  ]

  let posterByTournament = {}
  if (tournamentIds.length) {
    const { data, error } = await supabase
      .from('tournaments')
      .select('id, poster_path')
      .in('id', tournamentIds)
    if (error) console.error('Could not load tournament posters:', error.message)
    posterByTournament = Object.fromEntries(
      (data || []).filter((row) => row.poster_path).map((row) => [row.id, row.poster_path]),
    )
  }

  const [ownUrls, posterUrls] = await Promise.all([
    signPaths(DISCUSSION_IMAGE_BUCKET, topics.map((topic) => topic.image_path).filter(Boolean)),
    signPaths(TOURNAMENT_POSTER_BUCKET, Object.values(posterByTournament)),
  ])

  return topics.map((topic) => ({
    ...topic,
    image_url: topic.image_path
      ? ownUrls[topic.image_path] || ''
      : posterUrls[posterByTournament[topic.tournament_id]] || '',
  }))
}

export function compressDiscussionImage(file) {
  return compressCarouselImage(file, { maxWidth: 1600, maxHeight: 1600 })
}

export async function uploadDiscussionImage(blob) {
  const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `topics/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage
    .from(DISCUSSION_IMAGE_BUCKET)
    .upload(path, blob, { contentType: blob.type, upsert: false })
  if (error) throw new Error(/bucket/i.test(error.message) ? DISCUSSIONS_SETUP_HINT : error.message)
  return path
}

export async function removeDiscussionImage(path) {
  if (!path) return
  const { error } = await supabase.storage.from(DISCUSSION_IMAGE_BUCKET).remove([path])
  if (error) console.error('Could not remove old discussion image:', error.message)
}

// A stable colour per person, so avatars are easy to tell apart.
const AVATAR_COLORS = ['#087bc7', '#7a4fd0', '#c2410c', '#0f8a5f', '#be185d', '#0e7490', '#a16207']

export function avatarColor(seed = '') {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'T'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

// "now", "5m", "3h", "Mon", "Nov 3" or "Nov 3, 2025".
export function shortTime(value) {
  if (!value) return ''
  const date = new Date(value)
  const seconds = (Date.now() - date.getTime()) / 1000
  if (seconds < 60) return 'now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`
  if (seconds < 6 * 86400) return date.toLocaleDateString('en-US', { weekday: 'short' })
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function clockTime(value) {
  return value
    ? new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    : ''
}

export function dayLabel(value) {
  const date = new Date(value)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  })
}
