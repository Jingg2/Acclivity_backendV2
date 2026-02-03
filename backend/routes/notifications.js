const express = require('express');
const router = express.Router();
const https = require('https');

// Helper function to send Expo push notification
function sendExpoPushNotification(pushToken, title, body, data = {}) {
  return new Promise((resolve, reject) => {
    const message = {
      to: pushToken,
      sound: 'default',
      title: title,
      body: body,
      data: data,
    };

    const postData = JSON.stringify(message);

    const options = {
      hostname: 'exp.host',
      port: 443,
      path: '/--/api/v2/push/send',
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const req = https.request(options, (res) => {
      let responseData = '';

      res.on('data', (chunk) => {
        responseData += chunk;
      });

      res.on('end', () => {
        try {
          const result = JSON.parse(responseData);
          resolve(result);
        } catch (error) {
          reject(new Error('Failed to parse response: ' + error.message));
        }
      });
    });

    req.on('error', (error) => {
      console.error('Error sending Expo push notification:', error);
      reject(error);
    });

    req.write(postData);
    req.end();
  });
}

// Get all active notifications for mobile app with read status
router.get('/', (req, res) => {
  try {
    const userId = req.query.userId;
    const limit = parseInt(req.query.limit) || 50;
    
    // Create user_notification_reads table if it doesn't exist
    const createTableSql = `CREATE TABLE IF NOT EXISTS user_notification_reads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      notification_id INT NOT NULL,
      read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_user_notification (user_id, notification_id),
      INDEX (user_id),
      INDEX (notification_id),
      FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
    )`;
    
    req.db.query(createTableSql, [], (tableErr) => {
      if (tableErr) {
        console.error('Error creating user_notification_reads table:', tableErr);
        // Continue anyway - table might already exist
      }
      
      // Get notifications with read status if userId is provided
      // user_id NULL = for all customers, specific user_id = for that customer only
      let sql, params;
      if (userId) {
        // Convert userId to integer for proper comparison
        const userIdInt = parseInt(userId, 10);
        sql = `SELECT n.id, n.title, n.message, n.type, n.target_audience, n.user_id, n.created_at,
                      CASE WHEN unr.id IS NOT NULL THEN 1 ELSE 0 END as is_read
               FROM notifications n
               LEFT JOIN user_notification_reads unr ON n.id = unr.notification_id AND unr.user_id = ?
               WHERE n.is_active = 1 
               AND (n.user_id IS NULL OR n.user_id = ?)
               ORDER BY n.created_at DESC 
               LIMIT ?`;
        params = [userIdInt, userIdInt, limit];
      } else {
        sql = `SELECT id, title, message, type, target_audience, created_at, 0 as is_read
               FROM notifications 
               WHERE is_active = 1 
               AND user_id IS NULL
               ORDER BY created_at DESC 
               LIMIT ?`;
        params = [limit];
      }
      
      req.db.query(sql, params, (err, results) => {
        if (err) {
          console.error('Error fetching notifications:', err);
          return res.status(500).json({ 
            success: false, 
            message: 'Failed to fetch notifications',
            error: err.message 
          });
        }
        
        // Debug logging
        if (userId) {
          console.log(`[NOTIFICATIONS] User ${userId} query returned ${results.length} notifications`);
          results.forEach(n => {
            console.log(`  - Notification ID ${n.id}: user_id=${n.user_id}, title="${n.title}"`);
          });
        }
        
        // Format the results for the mobile app
        const formattedNotifications = results.map(notification => ({
          id: notification.id,
          title: notification.title,
          message: notification.message,
          type: notification.type || 'general',
          timestamp: notification.created_at,
          target_audience: notification.target_audience || 'all',
          is_read: notification.is_read === 1 || notification.is_read === true
        }));
        
        res.json({
          success: true,
          notifications: formattedNotifications
        });
      });
    });
  } catch (error) {
    console.error('Error in notifications route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Create push tokens table if it doesn't exist
const createPushTokensTable = (db, callback) => {
  const createTableSql = `CREATE TABLE IF NOT EXISTS user_push_tokens (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    push_token VARCHAR(255) NOT NULL,
    device_type VARCHAR(50) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY unique_user_token (user_id, push_token),
    INDEX (user_id),
    INDEX (push_token)
  )`;
  
  db.query(createTableSql, [], (err) => {
    if (err) {
      console.error('Error creating user_push_tokens table:', err);
    }
    if (callback) callback();
  });
};

// Save or update push token for a user
router.post('/push-token', (req, res) => {
  try {
    const { userId, pushToken, deviceType } = req.body;
    
    if (!userId || !pushToken) {
      return res.status(400).json({
        success: false,
        message: 'User ID and push token are required'
      });
    }

    createPushTokensTable(req.db, () => {
      const sql = `INSERT INTO user_push_tokens (user_id, push_token, device_type, updated_at)
                   VALUES (?, ?, ?, NOW())
                   ON DUPLICATE KEY UPDATE 
                   push_token = VALUES(push_token),
                   device_type = VALUES(device_type),
                   updated_at = NOW()`;
      
      req.db.query(sql, [userId, pushToken, deviceType || 'unknown'], (err, result) => {
        if (err) {
          console.error('Error saving push token:', err);
          return res.status(500).json({
            success: false,
            message: 'Failed to save push token',
            error: err.message
          });
        }
        
        res.json({
          success: true,
          message: 'Push token saved successfully'
        });
      });
    });
  } catch (error) {
    console.error('Error in push token route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Create notification (admin only - can be called from admin panel)
router.post('/', (req, res) => {
  try {
    const { title, message, type = 'general', target_audience = 'all', user_id } = req.body;
    
    if (!title || !message) {
      return res.status(400).json({
        success: false,
        message: 'Title and message are required'
      });
    }

    createPushTokensTable(req.db, () => {
      // If user_id is provided, create notification for specific user
      // Otherwise, create general notification
      let sql, params;
      if (user_id) {
        sql = `INSERT INTO notifications (user_id, title, message, type, target_audience, is_active, created_at, updated_at) 
               VALUES (?, ?, ?, ?, ?, 1, NOW(), NOW())`;
        params = [user_id, title, message, type, target_audience || 'customers'];
      } else {
        sql = `INSERT INTO notifications (title, message, type, target_audience, is_active, created_at, updated_at) 
               VALUES (?, ?, ?, ?, 1, NOW(), NOW())`;
        params = [title, message, type, target_audience];
      }
      
      req.db.query(sql, params, async (err, result) => {
        if (err) {
          console.error('Error creating notification:', err);
          return res.status(500).json({
            success: false,
            message: 'Failed to create notification',
            error: err.message
          });
        }
        
        const notificationId = result.insertId;
        
        // Send push notifications to relevant users
        try {
          let pushTokenSql;
          let pushTokenParams = [];
          
          if (user_id) {
            // Send to specific user only
            pushTokenSql = `SELECT DISTINCT push_token, user_id 
                           FROM user_push_tokens 
                           WHERE user_id = ? AND push_token IS NOT NULL AND push_token != ''`;
            pushTokenParams = [user_id];
          } else if (target_audience === 'all') {
            pushTokenSql = `SELECT DISTINCT push_token, user_id FROM user_push_tokens WHERE push_token IS NOT NULL AND push_token != ''`;
          } else if (target_audience === 'customers') {
            pushTokenSql = `SELECT DISTINCT upt.push_token, upt.user_id 
                           FROM user_push_tokens upt
                           JOIN user_account ua ON upt.user_id = ua.id
                           WHERE ua.role = 'customer' AND upt.push_token IS NOT NULL AND upt.push_token != ''`;
          } else {
            pushTokenSql = `SELECT DISTINCT push_token, user_id FROM user_push_tokens WHERE push_token IS NOT NULL AND push_token != ''`;
          }
          
          req.db.query(pushTokenSql, pushTokenParams, async (tokenErr, tokens) => {
            if (!tokenErr && tokens && tokens.length > 0) {
              const targetInfo = user_id ? `user ${user_id}` : `${tokens.length} users`;
              console.log(`📤 Sending push notifications to ${targetInfo} for notification ID ${notificationId}`);
              
              // Send push notifications (don't wait for all to complete)
              const pushPromises = tokens.map(token => {
                return sendExpoPushNotification(
                  token.push_token,
                  title,
                  message,
                  {
                    notificationId: notificationId,
                    type: type,
                    source: 'database'
                  }
                ).catch(err => {
                  console.error(`Failed to send push to token ${token.push_token.substring(0, 20)}...:`, err.message);
                });
              });
              
              // Fire and forget - don't block response
              Promise.all(pushPromises).then(() => {
                console.log(`✅ Push notifications sent for notification ID ${notificationId}`);
              }).catch(err => {
                console.error('Error sending some push notifications:', err);
              });
            } else {
              console.log('No push tokens found to send notifications');
            }
          });
        } catch (pushError) {
          console.error('Error in push notification sending:', pushError);
          // Don't fail the request if push fails
        }
        
        res.json({
          success: true,
          message: 'Notification created successfully',
          notification_id: notificationId
        });
      });
    });
  } catch (error) {
    console.error('Error in create notification route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Mark notification as read for a user
router.put('/:id/read', (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;
    
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }
    
    // Create table if it doesn't exist
    const createTableSql = `CREATE TABLE IF NOT EXISTS user_notification_reads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      notification_id INT NOT NULL,
      read_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_user_notification (user_id, notification_id),
      INDEX (user_id),
      INDEX (notification_id)
    )`;
    
    req.db.query(createTableSql, [], (tableErr) => {
      if (tableErr) {
        console.error('Error creating user_notification_reads table:', tableErr);
        // Continue anyway
      }
      
      // Insert or update read status
      const sql = `INSERT INTO user_notification_reads (user_id, notification_id, read_at)
                   VALUES (?, ?, NOW())
                   ON DUPLICATE KEY UPDATE read_at = NOW()`;
      
      req.db.query(sql, [userId, id], (err, result) => {
        if (err) {
          console.error('Error marking notification as read:', err);
          return res.status(500).json({
            success: false,
            message: 'Failed to mark notification as read',
            error: err.message
          });
        }
        
        res.json({
          success: true,
          message: 'Notification marked as read'
        });
      });
    });
  } catch (error) {
    console.error('Error in mark as read route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Trigger notification from database by ID
router.post('/trigger/:id', (req, res) => {
  try {
    const { id } = req.params;
    
    const sql = `SELECT id, title, message, type, target_audience, is_active, created_at 
                 FROM notifications 
                 WHERE id = ? AND is_active = 1`;
    
    req.db.query(sql, [id], (err, results) => {
      if (err) {
        console.error('Error fetching notification:', err);
        return res.status(500).json({
          success: false,
          message: 'Failed to fetch notification',
          error: err.message
        });
      }
      
      if (results.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Notification not found or not active'
        });
      }
      
      const notification = results[0];
      
      res.json({
        success: true,
        message: 'Notification fetched successfully',
        notification: {
          id: notification.id,
          title: notification.title,
          message: notification.message,
          type: notification.type || 'general',
          target_audience: notification.target_audience || 'all',
          timestamp: notification.created_at
        }
      });
    });
  } catch (error) {
    console.error('Error in trigger notification route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Get all active notifications for triggering
router.get('/trigger/all', (req, res) => {
  try {
    const sql = `SELECT id, title, message, type, target_audience, is_active, created_at 
                 FROM notifications 
                 WHERE is_active = 1 
                 ORDER BY created_at DESC 
                 LIMIT 50`;
    
    req.db.query(sql, [], (err, results) => {
      if (err) {
        console.error('Error fetching notifications:', err);
        return res.status(500).json({
          success: false,
          message: 'Failed to fetch notifications',
          error: err.message
        });
      }
      
      const formattedNotifications = results.map(notification => ({
        id: notification.id,
        title: notification.title,
        message: notification.message,
        type: notification.type || 'general',
        target_audience: notification.target_audience || 'all',
        timestamp: notification.created_at
      }));
      
      res.json({
        success: true,
        message: 'Notifications fetched successfully',
        notifications: formattedNotifications
      });
    });
  } catch (error) {
    console.error('Error in trigger all notifications route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Check for new notifications since last check (for polling)
router.get('/check-new', (req, res) => {
  try {
    const userId = req.query.userId;
    const lastCheckTime = req.query.lastCheckTime || '1970-01-01 00:00:00';
    const limit = parseInt(req.query.limit) || 50;
    
    // Parse and format the lastCheckTime properly
    let checkTime = lastCheckTime;
    // If it's in ISO format, convert to MySQL datetime format
    if (checkTime.includes('T')) {
      checkTime = checkTime.replace('T', ' ').substring(0, 19);
    }
    
    let sql, params;
    if (userId) {
      // Get only UNREAD notifications created after lastCheckTime
      // This ensures we only trigger notifications for unread items
      // user_id NULL = for all customers, specific user_id = for that customer only
      // Convert userId to integer for proper comparison
      const userIdInt = parseInt(userId, 10);
      sql = `SELECT n.id, n.title, n.message, n.type, n.target_audience, n.user_id, n.created_at,
                    CASE WHEN unr.id IS NOT NULL THEN 1 ELSE 0 END as is_read
             FROM notifications n
             LEFT JOIN user_notification_reads unr ON n.id = unr.notification_id AND unr.user_id = ?
             WHERE n.is_active = 1 
             AND n.created_at > ?
             AND (unr.id IS NULL OR unr.id = 0)
             AND (n.user_id IS NULL OR n.user_id = ?)
             ORDER BY n.created_at DESC 
             LIMIT ?`;
      params = [userIdInt, checkTime, userIdInt, limit];
    } else {
      // For users without userId, get all notifications (they're all considered unread)
      sql = `SELECT id, title, message, type, target_audience, created_at, 0 as is_read
             FROM notifications 
             WHERE is_active = 1 
             AND created_at > ?
             AND user_id IS NULL
             ORDER BY created_at DESC 
             LIMIT ?`;
      params = [checkTime, limit];
    }
    
    req.db.query(sql, params, (err, results) => {
      if (err) {
        console.error('Error checking for new notifications:', err);
        return res.status(500).json({ 
          success: false, 
          message: 'Failed to check for new notifications',
          error: err.message 
        });
      }
      
      const formattedNotifications = results.map(notification => ({
        id: notification.id,
        title: notification.title,
        message: notification.message,
        type: notification.type || 'general',
        timestamp: notification.created_at,
        target_audience: notification.target_audience || 'all',
        is_read: notification.is_read === 1 || notification.is_read === true
      }));
      
      console.log(`🔍 Checked for new notifications since ${checkTime}: Found ${formattedNotifications.length} new notifications`);
      
      res.json({
        success: true,
        hasNew: formattedNotifications.length > 0,
        count: formattedNotifications.length,
        notifications: formattedNotifications
      });
    });
  } catch (error) {
    console.error('Error in check new notifications route:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

module.exports = router;

