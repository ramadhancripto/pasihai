
import { generateUUID } from './transmissionProtocol.js'
import { getRoutingEngine } from './routingEngine.js'
import { getMultiPeerRelay } from './multiPeerRelay.js'
import { isDeviceTrusted, getTrustLevel, addTrustedDevice, updateDeviceLastSeen, isDeviceBlocked } from './deviceIdentity.js'
import { getBluetoothTransport } from './bluetoothTransport.js'
import { getWiFiDirectTransport } from './wifiDirectTransport.js'
import { createMessageEnvelope, DELIVERY_STATES, TRANSPORT_TYPES, PRIORITY } from './transmissionProtocol.js'
import { outboxManager } from './outboxManager.js'
import { contentCache } from './contentCache.js'
import { contentSharingIndex } from './contentSharingIndex.js'
import { syncEngine } from './syncEngine.js'

/**
 * PASIHAI — INTEREST-AWARE CONTENT DELIVERY ENGINE
 *
 * Implements intelligent content delivery based on user interests,
 * social graph relationships, and content relevance.
 */

const DELIVERY_PRIORITIES = {
  CRITICAL: 0,    // Emergency, security, direct messages
  HIGH: 1,        // Direct messages, followed content
  NORMAL: 2,      // Regular posts from followed sources
  LOW: 3,         // Recommended/discovered content
  BACKGROUND: 4   // Bulk sync, non-urgent
}

const INTEREST_WEIGHTS = {
  EXPLICIT_FOLLOW: 1.0,      // User explicitly follows
  STRONG_INTERACTION: 0.8,   // Frequent likes/comments/replies
  WEAK_INTERACTION: 0.4,     // Occasional views/likes
  IMPLICIT_INTEREST: 0.2,    // Inferred from behavior
  NO_INTEREST: 0.0           // No detected interest
}

const CONTENT_RELEVANCE_THRESHOLDS = {
  HIGH: 0.7,
  MEDIUM: 0.4,
  LOW: 0.1
}

const MAX_DELIVERY_ATTEMPTS = 3
const CONTENT_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

class ContentDeliveryEngine {
  constructor() {
    this.initialized = false
    this.deliveryQueue = new Map() // contentId -> delivery tasks
    this.activeDeliveries = new Map() // deliveryId -> delivery state
    this.deliveryHistory = new Map() // contentId -> delivery attempts
    this.userInterests = new Map() // userId -> interest profile
    this.deliveryStats = {
      queued: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
      skipped: 0
    }
    this.running = false
    this.processingInterval = null
  }

  /**
   * Initialize the content delivery engine
   */
  async initialize() {
    console.log('[ContentDeliveryEngine] Initializing...')

    // Load user interests from storage
    await this.loadUserInterests()

    // Start processing queue
    this.startProcessing()

    console.log('[ContentDeliveryEngine] Initialized')
    return true
  }

  /**
   * Queue content for delivery to interested users
   */
  async queueContentForDelivery(content, options = {}) {
    const contentId = content.id || generateUUID()
    const authorId = content.authorId || content.userId

    // Find interested recipients
    const recipients = await this.findInterestedRecipients(content, options)

    if (recipients.length === 0) {
      console.log(`[ContentDelivery] No interested recipients for content ${contentId}`)
      return { queued: 0, skipped: 0 }
    }

    const deliveryTasks = []
    let queued = 0
    let skipped = 0

    for (const recipient of recipients) {
      // Check if already delivered
      const deliveryKey = `${content.id}_${recipient.userId}`
      if (this.isAlreadyDelivered(content.id, recipient.userId)) {
        skipped++
        continue
      }

      // Calculate relevance score
      const relevance = await this.calculateRelevance(content, recipient)

      if (relevance < CONTENT_RELEVANCE_THRESHOLDS.LOW) {
        skipped++
        continue
      }

      // Determine priority
      const priority = this.calculatePriority(content, recipient, relevance)

      // Create delivery task
      const deliveryTask = {
        deliveryId: generateUUID(),
        contentId: content.id,
        contentType: content.type || 'post',
        content: content,
        senderId: content.authorId || content.userId,
        recipientId: recipient.userId,
        relevance,
        priority: this.mapRelevanceToPriority(relevance),
        status: 'pending',
        attempts: 0,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + CONTENT_TTL_MS).toISOString(),
        metadata: {
          contentType: content.type || 'post',
          authorId: content.authorId,
          contentSize: this.estimateContentSize(content)
        }
      }

      this.deliveryQueue.set(deliveryTask.deliveryId, deliveryTask)
      deliveryTask.deliveryId = deliveryTask.deliveryId
      queued++
    }

    this.deliveryStats.queued += queued
    this.deliveryStats.skipped += skipped

    // Process queue immediately if high priority items exist
    const hasHighPriority = Array.from(this.deliveryQueue.values())
      .some(t => t.priority <= PRIORITY.HIGH)

    if (queued > 0) {
      this.processQueue()
    }

    return { queued, skipped, recipients: recipients.length }
  }

  /**
   * Find recipients interested in content
   */
  async findInterestedRecipients(content, options = {}) {
    const authorId = content.authorId || content.userId
    const recipients = []

    // Get author's social graph
    const socialGraph = await this.getSocialGraph(content.authorId)

    // Direct followers (explicit interest)
    for (const follower of socialGraph.followers) {
      if (!isDeviceBlocked(follower.userId) && !isDeviceBlocked(content.authorId)) {
        recipients.push({
          userId: follower.userId,
          interestType: 'EXPLICIT_FOLLOW',
          interestWeight: INTEREST_WEIGHTS.EXPLICIT_FOLLOW,
          relationship: 'follower'
        })
      }
    }

    // Friends (mutual follows - strong interest)
    for (const friend of socialGraph.friends) {
      if (!isDeviceBlocked(friend.userId) && !isDeviceBlocked(content.authorId)) {
        recipients.push({
          userId: friend.userId,
          interestType: 'STRONG_INTERACTION',
          interestWeight: INTEREST_WEIGHTS.STRONG_INTERACTION,
          relationship: 'friend'
        })
      }
    }

    // Community/Group members (if content is in a group/community)
    if (content.groupId) {
      const members = await this.getGroupMembers(content.groupId)
      for (const member of members) {
        if (member.userId !== content.authorId && !isDeviceBlocked(member.userId)) {
          recipients.push({
            userId: member.userId,
            interestType: 'GROUP_MEMBER',
            interestWeight: 0.6,
            relationship: 'group_member'
          })
        }
      }
    }

    // Community members
    if (content.communityId) {
      const members = await this.getCommunityMembers(content.communityId)
      for (const member of members) {
        if (member.userId !== content.authorId && !isDeviceBlocked(member.userId)) {
          recipients.push({
            userId: member.userId,
            interestType: 'COMMUNITY_MEMBER',
            interestWeight: 0.5,
            relationship: 'community_member'
          })
        }
      }
    }

    // Channel followers
    if (content.channelId) {
      const followers = await this.getChannelFollowers(content.channelId)
      for (const follower of followers) {
        if (!isDeviceBlocked(follower.userId)) {
          recipients.push({
            userId: follower.userId,
            interestType: 'CHANNEL_FOLLOWER',
            interestWeight: INTEREST_WEIGHTS.EXPLICIT_FOLLOW,
            relationship: 'channel_follower'
          })
        }
      }
    }

    // Content-based interest matching (for discovery)
    if (options.includeDiscovery) {
      const interestedUsers = await this.findUsersByContentInterest(content)
      for (const user of interestedUsers) {
        if (!recipients.some(r => r.userId === user.userId)) {
          recipients.push({
            userId: user.userId,
            interestType: 'IMPLICIT_INTEREST',
            interestWeight: INTEREST_WEIGHTS.IMPLICIT_INTEREST,
            relationship: 'discovered'
          })
        }
      }
    }

    // Deduplicate by userId, keep highest interest weight
    const uniqueRecipients = new Map()
    for (const recipient of recipients) {
      const existing = uniqueRecipients.get(recipient.userId)
      if (!existing || recipient.interestWeight > existing.interestWeight) {
        uniqueRecipients.set(recipient.userId, recipient)
      }
    }

    return Array.from(uniqueRecipients.values())
  }

  /**
   * Calculate content relevance for a specific recipient
   */
  async calculateRelevance(content, recipient) {
    let relevance = 0

    // Base interest weight from relationship
    relevance += recipient.interestWeight || 0

    // Boost for explicit interactions
    const interactionScore = await this.getInteractionScore(content.authorId, recipient.userId)
    relevance += interactionScore * 0.3

    // Content type preference
    const contentTypePreference = await this.getContentTypePreference(recipient.userId, content.type || 'post')
    relevance += contentTypePreference * 0.2

    // Recency boost
    const contentAge = Date.now() - new Date(content.createdAt).getTime()
    const recencyBoost = Math.max(0, 1 - (contentAge / (7 * 24 * 60 * 60 * 1000))) * 0.2
    relevance += recencyBoost

    // Author relationship boost
    const authorRelationship = await this.getRelationshipStrength(content.authorId, recipient.userId)
    relevance += authorRelationship * 0.2

    // Content quality signals
    const qualityScore = this.calculateContentQuality(content)
    relevance += qualityScore * 0.1

    // Normalize to 0-1
    return Math.min(1, Math.max(0, relevance))
  }

  /**
   * Map relevance to delivery priority
   */
  mapRelevanceToPriority(relevance) {
    if (relevance >= CONTENT_RELEVANCE_THRESHOLDS.HIGH) return PRIORITY.P0
    if (relevance >= CONTENT_RELEVANCE_THRESHOLDS.MEDIUM) return PRIORITY.P1
    if (relevance >= CONTENT_RELEVANCE_THRESHOLDS.LOW) return PRIORITY.P2
    return PRIORITY.P3
  }

  /**
   * Calculate delivery priority
   */
  calculatePriority(content, recipient, relevance) {
    let priority = this.mapRelevanceToPriority(relevance)

    // Boost for direct messages
    if (content.type === 'message' || content.type === 'direct_message') {
      return PRIORITY.P0
    }

    // Boost for live content
    if (content.kind === 'live' || content.kind === 'liveActivity') {
      return Math.max(priority, PRIORITY.P0)
    }

    // Boost for urgent content
    if (content.urgent === true) {
      return Math.max(priority, PRIORITY.P0)
    }

    // Reduce for expired content
    if (content.expiresAt && new Date(content.expiresAt) < new Date()) {
      return Math.min(priority + 1, PRIORITY.P4)
    }

    return priority
  }

  /**
   * Process delivery queue
   */
  async processQueue() {
    if (this.processing) return
    this.processing = true

    try {
      const pendingDeliveries = Array.from(this.deliveryQueue.values())
        .filter(d => d.status === 'pending')
        .sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt)

      for (const delivery of pendingDeliveries) {
        if (delivery.attempts >= MAX_DELIVERY_ATTEMPTS) {
          delivery.status = 'failed'
          delivery.error = 'Max delivery attempts exceeded'
          this.deliveryStats.failed++
          continue
        }

        if (new Date(delivery.expiresAt) < new Date()) {
          delivery.status = 'expired'
          this.deliveryStats.skipped++
          continue
        }

        try {
          delivery.status = 'sending'
          delivery.attempts++
          delivery.lastAttemptAt = new Date().toISOString()

          const result = await this.deliverContent(delivery)

          if (result.success) {
            delivery.status = 'delivered'
            delivery.deliveredAt = new Date().toISOString()
            this.markAsDelivered(delivery.contentId, delivery.recipientId)
            this.deliveryStats.delivered++
          } else {
            delivery.status = 'pending'
            delivery.lastError = result.error
            this.deliveryStats.failed++
          }
        } catch (error) {
          delivery.status = 'pending'
          delivery.lastError = error.message
          this.deliveryStats.failed++
          console.error('[ContentDelivery] Delivery error:', error)
        }
      }
    } finally {
      this.processing = false
    }
  }

  /**
   * Deliver content to recipient
   */
  async deliverContent(delivery) {
    try {
      // Check if recipient is online
      const isOnline = await this.isUserOnline(delivery.recipientId)

      let transport
      if (isOnline) {
        // Try direct delivery
        transport = await this.sendViaInternet(delivery)
      } else {
        // Try local transport
        transport = await this.sendViaLocalTransport(delivery)
      }

      if (!transport.success) {
        // Queue for later delivery
        this.scheduleRetry(delivery)
        return { success: false, error: transport?.error || 'No transport available' }
      }

      // Record successful delivery
      await this.recordDelivery(delivery, transport)

      return { success: true, transport: transport.type }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  /**
   * Deliver via internet
   */
  async sendViaInternet(delivery) {
    try {
      const { supabaseContentRepository } = await import('../data/repositories/supabaseContentRepository.js')

      // Send via Supabase (server will handle push notification)
      const result = await supabaseContentRepository.deliverContent(
        delivery.contentId,
        delivery.recipientId,
        delivery.content
      )

      return { success: result.success, type: 'internet', messageId: result.messageId }
    } catch (error) {
      return { success: false, error: error.message }
    }
  }

  /**
   * Deliver via local transport (Bluetooth, Wi-Fi Direct, etc.)
   */
  async sendViaLocalTransport(delivery) {
    const routingEngine = await import('./routingEngine.js').then(m => m.getRoutingEngine())

    const envelope = createMessageEnvelope({
      content: delivery.content,
      contentId: delivery.contentId,
      contentType: delivery.contentType
    }, {
      senderId: delivery.content.authorId,
      recipientId: delivery.recipientId,
      contentType: delivery.contentType,
      priority: delivery.priority
    })

    const routeResult = getRoutingEngine().selectRoute({
      type: delivery.contentType,
      size: delivery.metadata.contentSize,
      urgency: delivery.priority === PRIORITY.P0 ? 'critical' :
             delivery.priority === PRIORITY.P1 ? 'high' : 'normal',
      recipientId: delivery.recipientId
    })

    if (!routeResult.route) {
      return { success: false, error: 'No transport available' }
    }

    return await routeResult.route.send(envelope)
  }

  /**
   * Schedule retry for failed delivery
   */
  scheduleRetry(delivery) {
    const delay = Math.min(1000 * Math.pow(2, delivery.attempts), 300000) // Max 5 min

    setTimeout(() => {
      delivery.status = 'pending'
      this.processQueue()
    }, delay)
  }

  /**
   * Mark content as delivered to recipient
   */
  markAsDelivered(contentId, recipientId) {
    const key = `${contentId}_${recipientId}`
    this.deliveryHistory.set(key, {
      deliveredAt: new Date().toISOString(),
      status: 'delivered'
    })
  }

  /**
   * Check if already delivered
   */
  isAlreadyDelivered(contentId, recipientId) {
    const key = `${contentId}_${recipientId}`
    return this.deliveryHistory.has(key)
  }

  /**
   * Record successful delivery
   */
  async recordDelivery(delivery, transport) {
    const key = `${delivery.contentId}_${delivery.recipientId}`
    this.deliveryHistory.set(key, {
      deliveredAt: new Date().toISOString(),
      transport: transport.type,
      messageId: transport.messageId,
      status: 'delivered'
    })

    // Update stats
    this.deliveryStats.delivered++
  }

  /**
   * Schedule retry for failed delivery
   */
  scheduleRetry(delivery) {
    const delay = Math.min(1000 * Math.pow(2, delivery.attempts), 300000) // Max 5 min

    setTimeout(() => {
      delivery.status = 'pending'
      this.processQueue()
    }, delay)
  }

  /**
   * Record delivery attempt
   */
  recordDeliveryAttempt(delivery, success, error = null) {
    const key = `${delivery.contentId}_${delivery.recipientId}_${delivery.attempts}`
    this.deliveryHistory.set(key, {
      attemptedAt: new Date().toISOString(),
      success,
      error: error?.message,
      transport: delivery.transport
    })
  }

  /**
   * Check if user is online
   */
  async isUserOnline(userId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('profiles')
        .select('last_seen')
        .eq('user_id', userId)
        .single()

      if (!data) return false

      const lastSeen = new Date(data.last_seen).getTime()
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000

      return data.last_seen > fiveMinutesAgo
    } catch {
      return false
    }
  }

  /**
   * Get social graph for user
   */
  async getSocialGraph(userId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')

      // Get followers
      const { data: followers } = await supabase
        .from('follows')
        .select('follower_id, profiles!follower_id(username, display_name, avatar_tone)')
        .eq('followee_id', userId)
        .eq('status', 'accepted')

      // Get friends (mutual follows)
      const { data: friends } = await supabase.rpc('get_mutual_friends', { p_user_id: userId })

      return {
        followers: followers || [],
        friends: friends || []
      }
    } catch {
      return { followers: [], friends: [] }
    }
  }

  /**
   * Get group members
   */
  async getGroupMembers(groupId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('chat_participants')
        .select('user_id, role, status')
        .eq('conversation_id', groupId)
        .eq('status', 'active')
      return data || []
    } catch {
      return []
    }
  }

  /**
   * Get community members
   */
  async getCommunityMembers(communityId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('space_members')
        .select('user_id, role, status')
        .eq('space_id', communityId)
        .eq('status', 'active')
      return data || []
    } catch {
      return []
    }
  }

  /**
   * Get channel followers
   */
  async getChannelFollowers(channelId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('follows')
        .select('follower_id, profiles!follower_id(username, display_name, avatar_tone)')
        .eq('followee_id', channelId)
        .eq('status', 'accepted')
      return data || []
    } catch {
      return []
    }
  }

  /**
   * Find users interested in content topic
   */
  async findUsersByContentInterest(content) {
    // Extract topics/keywords from content
    const topics = this.extractTopics(content)

    // This would query a search index or ML model
    // For now, return empty - would be implemented with search infrastructure
    return []
  }

  /**
   * Extract topics from content
   */
  extractTopics(content) {
    const text = content.text || content.title || content.description || ''
    // Simple keyword extraction - in production would use NLP
    const words = text.toLowerCase().split(/\s+/)
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'been', 'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them'])
    return words.filter(w => w.length > 3 && !stopWords.has(w)).slice(0, 10)
  }

  /**
   * Get interaction score between two users
   */
  async getInteractionScore(userId1, userId2) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase.rpc('get_interaction_score', {
        p_user1: userId1,
        p_user2: userId2
      })
      return data || 0
    } catch {
      return 0
    }
  }

  /**
   * Get content type preference for user
   */
  async getContentTypePreference(userId, contentType) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('user_content_preferences')
        .select('preference_score')
        .eq('user_id', userId)
        .eq('content_type', contentType)
        .single()
      return data?.preference_score || 0.5
    } catch {
      return 0.5
    }
  }

  /**
   * Get relationship strength between users
   */
  async getRelationshipStrength(userId1, userId2) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase.rpc('get_relationship_strength', {
        p_user1: userId1,
        p_user2: userId2
      })
      return data || 0
    } catch {
      return 0
    }
  }

  /**
   * Calculate content quality score
   */
  calculateContentQuality(content) {
    let score = 0.5 // Base score

    // Has media
    if (content.mediaUrl || content.media) score += 0.1

    // Has substantial text
    const textLength = (content.text || '').length
    if (textLength > 100) score += 0.1
    else if (textLength > 50) score += 0.05

    // Has media
    if (content.mediaUrl || content.media) score += 0.1

    // Has hashtags/topics
    if (content.hashtags && content.hashtags.length > 0) score += 0.05

    // Engagement signals (if available)
    if (content.stats) {
      if (content.stats.reactions > 10) score += 0.1
      if (content.stats.comments > 5) score += 0.05
      if (content.stats.shares > 3) score += 0.05
    }

    return Math.min(1, score)
  }

  /**
   * Estimate content size for delivery planning
   */
  estimateContentSize(content) {
    let size = (content.text || '').length
    if (content.mediaUrl) size += 1024 * 1024 // ~1MB estimate for media
    if (content.media) size += content.media.size || 1024 * 1024
    return size
  }

  /**
   * Check if user is online
   */
  async isUserOnline(userId) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('profiles')
        .select('last_seen')
        .eq('user_id', userId)
        .single()

      if (!data) return false

      const lastSeen = new Date(data.last_seen).getTime()
      const fiveMinutesAgo = Date.now() - 5 * 60 * 1000

      return data.last_seen > fiveMinutesAgo
    } catch {
      return false
    }
  }

  /**
   * Get user's content type preference
   */
  async getContentTypePreference(userId, contentType) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase
        .from('user_content_preferences')
        .select('preference_score')
        .eq('user_id', userId)
        .eq('content_type', contentType)
        .single()
      return data?.preference_score || 0.5
    } catch {
      return 0.5
    }
  }

  /**
   * Get relationship strength
   */
  async getRelationshipStrength(userId1, userId2) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase.rpc('get_relationship_strength', {
        p_user1: userId1,
        p_user2: userId2
      })
      return data || 0
    } catch {
      return 0
    }
  }

  /**
   * Calculate interaction score
   */
  async calculateInteractionScore(userId1, userId2) {
    try {
      const { supabase } = await import('../../lib/supabaseClient.js')
      const { data } = await supabase.rpc('get_interaction_score', {
        p_user1: userId1,
        p_user2: userId2
      })
      return data || 0
    } catch {
      return 0
    }
  }

  /**
   * Load user interests from storage
   */
  async loadUserInterests() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem('pasihai_user_interests')
        if (stored) {
          const interests = JSON.parse(stored)
          for (const [userId, interests] of Object.entries(interests)) {
            this.userInterests.set(userId, interests)
          }
        }
      }
    } catch (e) {
      console.warn('[ContentDelivery] Failed to load user interests:', e)
    }
  }

  /**
   * Save user interests to storage
   */
  async saveUserInterests() {
    try {
      const interests = Object.fromEntries(this.userInterests)
      localStorage.setItem('pasihai_user_interests', JSON.stringify(interests))
    } catch (e) {
      console.warn('[ContentDelivery] Failed to save user interests:', e)
    }
  }

  /**
   * Start processing queue
   */
  startProcessing() {
    if (this.running) return
    this.running = true
    this.processInterval = setInterval(() => this.processQueue(), 5000)
    console.log('[ContentDeliveryEngine] Processing started')
  }

  /**
   * Stop processing
   */
  stopProcessing() {
    this.running = false
    if (this.processInterval) {
      clearInterval(this.processInterval)
      this.processInterval = null
    }
  }

  /**
   * Get delivery statistics
   */
  getStats() {
    return {
      ...this.deliveryStats,
      queueSize: this.deliveryQueue.size,
      activeDeliveries: this.activeDeliveries.size,
      pendingCount: Array.from(this.deliveryQueue.values()).filter(d => d.status === 'pending').length
    }
  }

  /**
   * Shutdown
   */
  shutdown() {
    this.stopProcessing()
    this.deliveryQueue.clear()
    this.activeDeliveries.clear()
    this.deliveryHistory.clear()
  }
}

let contentDeliveryEngineInstance = null

export function getContentDeliveryEngine() {
  if (!contentDeliveryEngineInstance) {
    contentDeliveryEngineInstance = new ContentDeliveryEngine()
  }
  return contentDeliveryEngineInstance
}

export function createContentDeliveryEngine() {
  return new ContentDeliveryEngine()
}

export default ContentDeliveryEngine