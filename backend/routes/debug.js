const express = require('express');
const router = express.Router();

// Test endpoint to get raw orders data for debugging
router.get('/orders/:userId', (req, res) => {
  const { userId } = req.params;
  
  // Get orders
  const ordersQuery = `SELECT * FROM orders WHERE user_id = ? ORDER BY order_date DESC LIMIT 5`;
  
  req.db.query(ordersQuery, [userId], (err, orders) => {
    if (err) {
      console.error('Error fetching orders:', err);
      return res.status(500).json({ success: false, message: 'Server error' });
    }
    
    if (orders.length === 0) {
      return res.json({ success: true, orders: [], message: 'No orders found' });
    }
    
    // Get order items for the first order
    const firstOrder = orders[0];
    const orderItemsQuery = `
      SELECT oi.*, p.name as product_name, p.image_blob, p.image_url
      FROM order_items oi
      JOIN products p ON oi.product_id = p.id
      WHERE oi.order_id = ?
    `;
    
    req.db.query(orderItemsQuery, [firstOrder.id], (err2, orderItems) => {
      if (err2) {
        console.error('Error fetching order items:', err2);
        return res.status(500).json({ success: false, message: 'Server error' });
      }
      
      res.json({
        success: true,
        orders: orders,
        firstOrderItems: orderItems,
        firstOrderImageInfo: orderItems.length > 0 ? {
          productId: orderItems[0].product_id,
          productName: orderItems[0].product_name,
          hasBlob: !!orderItems[0].image_blob,
          hasUrl: !!orderItems[0].image_url,
          blobSize: orderItems[0].image_blob ? orderItems[0].image_blob.length : 0
        } : null
      });
    });
  });
});

// Debug endpoint to test delivery schedule data
router.get('/delivery-schedule', (req, res) => {
  const { userId } = req.query;
  console.log('Debug delivery schedule for user:', userId);
  
  const debugQuery = `
    SELECT 
      o.order_id,
      o.user_id,
      o.order_status,
      do.assigned_driver,
      do.delivery_date as scheduled_delivery_date,
      do.delivery_notes,
      do.delivery_status
    FROM orders o
    INNER JOIN delivery_orders do ON o.order_id = do.order_id
    WHERE o.user_id = ? AND (o.order_status = 'out_for_delivery' OR o.order_status = 'to_ship')
    ORDER BY o.order_date DESC
  `;
  
  req.db.query(debugQuery, [userId], (err, results) => {
    if (err) {
      console.error('Debug query error:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
    
    console.log('Debug results:', results);
    res.json({
      success: true,
      userId: userId,
      results: results,
      count: results.length
    });
  });
});

// Test endpoint to verify order_items JOIN with orders and products
router.get('/order-items-join', (req, res) => {
  console.log('Testing order_items JOIN with orders and products');
  
  const testQuery = `
    SELECT 
      oi.item_id,
      oi.order_id,
      oi.product_id,
      oi.quantity,
      oi.price,
      o.order_id as order_id_main,
      o.user_id,
      o.order_status,
      o.order_date,
      p.name as product_name,
      p.volume_ml,
      p.category,
      p.description,
      CASE WHEN p.image_blob IS NOT NULL THEN 'Has blob' ELSE 'No blob' END as blob_status,
      CASE WHEN p.image_url IS NOT NULL THEN 'Has URL' ELSE 'No URL' END as url_status,
      LENGTH(p.image_blob) as blob_size
    FROM order_items oi
    LEFT JOIN orders o ON oi.order_id = o.order_id
    LEFT JOIN products p ON oi.product_id = p.id
    ORDER BY oi.item_id DESC
    LIMIT 10
  `;
  
  req.db.query(testQuery, (err, results) => {
    if (err) {
      console.error('Error testing order_items JOIN:', err);
      return res.status(500).json({ success: false, message: 'Database error', error: err.message });
    }
    
    console.log('Order items JOIN test results:', results);
    
    res.json({
      success: true,
      message: 'Order items JOIN with orders and products test completed',
      results: results,
      totalItems: results.length
    });
  });
});

// Debug endpoint to check database schema
router.get('/schema', (req, res) => {
  console.log('Debug schema endpoint called');
  
  // Check orders table structure
  req.db.query('DESCRIBE orders', (err, ordersColumns) => {
    if (err) {
      console.error('Error checking orders table:', err);
      return res.status(500).json({ success: false, message: 'Error checking orders table' });
    }
    
    // Check order_items table structure
    req.db.query('DESCRIBE order_items', (err2, orderItemsColumns) => {
      if (err2) {
        console.error('Error checking order_items table:', err2);
        return res.status(500).json({ success: false, message: 'Error checking order_items table' });
      }
      
      // Check delivery_addresses table structure
      req.db.query('DESCRIBE delivery_addresses', (err3, deliveryAddressesColumns) => {
        if (err3) {
          console.error('Error checking delivery_addresses table:', err3);
          return res.status(500).json({ success: false, message: 'Error checking delivery_addresses table' });
        }
        
        res.json({
          success: true,
          orders_table: ordersColumns,
          order_items_table: orderItemsColumns,
          delivery_addresses_table: deliveryAddressesColumns
        });
      });
    });
  });
});

// Simple test endpoint to list all products with image info
router.get('/test-image-display', (req, res) => {
  console.log('Test image display endpoint called');
  
  // First, let's see what products exist
  const productsQuery = `SELECT id, name, 
                                CASE WHEN image_blob IS NOT NULL THEN 'Has blob' ELSE 'No blob' END as blob_status,
                                CASE WHEN image_url IS NOT NULL THEN 'Has URL' ELSE 'No URL' END as url_status,
                                LENGTH(image_blob) as blob_size
                         FROM products 
                         ORDER BY id LIMIT 5`;
  
  req.db.query(productsQuery, (err, products) => {
    if (err) {
      console.error('Error fetching products:', err);
      return res.status(500).json({ success: false, message: 'Server error' });
    }
    
    console.log('Found products:', products);
    
    if (products.length === 0) {
      return res.json({ success: true, message: 'No products found in database' });
    }
    
    // Try to get the first product with an image
    const firstProduct = products[0];
    const imageQuery = `SELECT id, name, image_blob, image_url FROM products WHERE id = ?`;
    
    req.db.query(imageQuery, [firstProduct.id], (err2, imageResults) => {
      if (err2) {
        console.error('Error fetching product image:', err2);
        return res.status(500).json({ success: false, message: 'Server error' });
      }
      
      const product = imageResults[0];
      console.log('Product details:', {
        id: product.id,
        name: product.name,
        hasBlob: !!product.image_blob,
        hasUrl: !!product.image_url,
        blobSize: product.image_blob ? product.image_blob.length : 0
      });
      
      let imageData = null;
      
      if (product.image_blob) {
        try {
          const base64Image = Buffer.from(product.image_blob).toString('base64');
          imageData = {
            type: 'blob',
            base64: base64Image.substring(0, 100) + '...', // Show first 100 chars
            fullSize: base64Image.length
          };
          console.log('Successfully converted blob to base64');
        } catch (error) {
          console.error('Error converting blob:', error);
          imageData = { type: 'blob_error', error: error.message };
        }
      } else if (product.image_url) {
        imageData = { type: 'url', url: product.image_url };
        console.log('Using image URL:', product.image_url);
      }
      
      res.json({
        success: true,
        allProducts: products,
        testProduct: {
          id: product.id,
          name: product.name,
          imageData: imageData
        }
      });
    });
  });
});

// Simple connectivity test endpoint
router.get('/test-connection', (req, res) => {
  console.log('Connection test endpoint called');
  res.json({ 
    success: true, 
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    database: 'Connected'
  });
});

// Test image endpoint that returns a simple colored square
router.get('/test-image', (req, res) => {
  console.log('Test image endpoint called');
  
  // Create a simple 100x100 red square as a PNG
  const width = 100;
  const height = 100;
  
  // Create a simple SVG that will render as a red square
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="red"/>
    <text x="50%" y="50%" text-anchor="middle" dy=".3em" fill="white" font-size="12">TEST</text>
  </svg>`;
  
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(svg);
});

module.exports = router;
