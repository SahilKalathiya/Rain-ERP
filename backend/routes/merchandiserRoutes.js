const express = require('express');
const router = express.Router();
const merchandiserController = require('../controllers/merchandiserController');

// Users / Merchandisers
router.get('/users', merchandiserController.getUsers);

// Quick Order Allocation & Re-allocation
router.post('/orders/quick-create', merchandiserController.quickCreateOrder);
router.put('/orders/:orderId/reallocate', merchandiserController.reallocateOrder);

// Sample Collection Checklist
router.get('/orders/:orderId/checklist', merchandiserController.getChecklist);
router.put('/orders/:orderId/checklist', merchandiserController.updateChecklist);

// Process Flow Builder & Start Order
router.get('/orders/:orderId/process-flow', merchandiserController.getProcessFlow);
router.put('/orders/:orderId/process-flow', merchandiserController.saveProcessFlow);
router.post('/orders/:orderId/start', merchandiserController.startOrderWorkflow);

// Advance 7-Stage Process Lifecycle
router.post('/flows/:flowId/advance', merchandiserController.advanceProcessStage);

// Daily To-Do & Notifications
router.get('/todos', merchandiserController.getTodos);
router.get('/notifications', merchandiserController.getNotifications);
router.put('/notifications/:id/read', merchandiserController.markNotificationRead);

module.exports = router;
