const { pool } = require('../config/db');

/**
 * Merchandiser Workflow, Sample Checklist, Process Flow & Auto To-Do Engine
 */

// Helper: Calculate YYYY-MM-DD offset
const addDaysStr = (dateStr, days) => {
  const d = dateStr ? new Date(dateStr) : new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return d.toISOString().split('T')[0];
};

// 1. Get all merchandisers / team users (dynamic, not hardcoded)
exports.getUsers = async (req, res) => {
  try {
    const { role } = req.query;
    let sql = 'SELECT id, name, email, phone, role, avatar FROM users';
    const params = [];
    if (role) {
      sql += ' WHERE role = ?';
      params.push(role);
    }
    sql += ' ORDER BY id ASC';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 2. Quick Create Order (Master Admin / Head Merchandiser)
exports.quickCreateOrder = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const {
      style_name,
      order_date,
      allocated_merchandiser_id,
      allocated_merchandiser_name,
      created_by = 'Head Merchandiser'
    } = req.body;

    if (!style_name || !allocated_merchandiser_name) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Style Name and Allocated Merchandiser are required.' });
    }

    const orderId = `ORD-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const dateVal = order_date || new Date().toISOString().split('T')[0];

    await connection.query(
      `INSERT INTO sales_orders
       (id, style_name, order_date, status, stage, allocated_merchandiser_id, allocated_merchandiser_name, created_by)
       VALUES (?, ?, ?, 'Allocated', 'Allocated to Merchandiser', ?, ?, ?)`,
      [orderId, style_name, dateVal, allocated_merchandiser_id || null, allocated_merchandiser_name, created_by]
    );

    // Log initial allocation
    await connection.query(
      `INSERT INTO order_allocation_logs
       (order_id, from_merchandiser_id, from_merchandiser_name, to_merchandiser_id, to_merchandiser_name, changed_by, reason)
       VALUES (?, NULL, NULL, ?, ?, ?, 'Initial Order Allocation')`,
      [orderId, allocated_merchandiser_id || 0, allocated_merchandiser_name, created_by]
    );

    // Create default Sample Collection Checklist
    await connection.query(
      `INSERT INTO order_sample_checklists (order_id) VALUES (?)`,
      [orderId]
    );

    // Create Sample Checklist To-Do for Junior Merchandiser
    await connection.query(
      `INSERT INTO merchandiser_todos
       (order_id, style_name, merchandiser_id, merchandiser_name, todo_type, stage, title, description, status)
       VALUES (?, ?, ?, ?, 'SAMPLE_CHECKLIST', 'CHECKLIST_PENDING', ?, ?, 'ACTIVE')`,
      [
        orderId,
        style_name,
        allocated_merchandiser_id || null,
        allocated_merchandiser_name,
        `Collect fabric & thread samples for "${style_name}"`,
        'Complete dye/print matching fabrics & thread details checklist in order form.'
      ]
    );

    // Send "New Order rcd" Notification
    await connection.query(
      `INSERT INTO merchandiser_notifications (user_id, user_name, order_id, title, message)
       VALUES (?, ?, ?, 'New Order rcd', ?)`,
      [
        allocated_merchandiser_id || null,
        allocated_merchandiser_name,
        orderId,
        `New Order rcd: Style "${style_name}" (${orderId}) has been allocated to you by ${created_by}. Please fill in the order details.`
      ]
    );

    await connection.commit();
    res.status(201).json({
      success: true,
      message: 'Order created and allocated successfully.',
      data: { id: orderId, style_name, order_date: dateVal, allocated_merchandiser_id, allocated_merchandiser_name }
    });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 3. Re-allocate Merchandiser anytime (even after work has started)
exports.reallocateOrder = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { orderId } = req.params;
    const {
      to_merchandiser_id,
      to_merchandiser_name,
      changed_by = 'Head Merchandiser',
      reason = 'Re-allocated by Head Merchandiser'
    } = req.body;

    const [orders] = await connection.query('SELECT * FROM sales_orders WHERE id = ?', [orderId]);
    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const order = orders[0];

    await connection.query(
      `UPDATE sales_orders SET allocated_merchandiser_id = ?, allocated_merchandiser_name = ? WHERE id = ?`,
      [to_merchandiser_id || null, to_merchandiser_name, orderId]
    );

    await connection.query(
      `INSERT INTO order_allocation_logs
       (order_id, from_merchandiser_id, from_merchandiser_name, to_merchandiser_id, to_merchandiser_name, changed_by, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        orderId,
        order.allocated_merchandiser_id,
        order.allocated_merchandiser_name,
        to_merchandiser_id || 0,
        to_merchandiser_name,
        changed_by,
        reason
      ]
    );

    // Transfer all active/snoozed To-Dos for this order to the new merchandiser
    await connection.query(
      `UPDATE merchandiser_todos SET merchandiser_id = ?, merchandiser_name = ? WHERE order_id = ? AND status != 'COMPLETED'`,
      [to_merchandiser_id || null, to_merchandiser_name, orderId]
    );

    // Notify new merchandiser
    await connection.query(
      `INSERT INTO merchandiser_notifications (user_id, user_name, order_id, title, message)
       VALUES (?, ?, ?, 'New Order rcd (Re-allocated)', ?)`,
      [
        to_merchandiser_id || null,
        to_merchandiser_name,
        orderId,
        `Style "${order.style_name}" (${orderId}) has been re-allocated to you by ${changed_by}.`
      ]
    );

    await connection.commit();
    res.json({ success: true, message: 'Merchandiser re-allocated successfully.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 4. Get & Update Sample Collection Checklist
exports.getChecklist = async (req, res) => {
  try {
    const { orderId } = req.params;
    const [rows] = await pool.query('SELECT * FROM order_sample_checklists WHERE order_id = ?', [orderId]);
    res.json({ success: true, data: rows[0] || null });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.updateChecklist = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { orderId } = req.params;
    const {
      dye_print_fabrics_status = 'Pending',
      dye_print_fabrics_remark = '',
      thread_details_status = 'Pending',
      thread_details_remark = ''
    } = req.body;

    const isCompleted =
      (dye_print_fabrics_status === 'Yes' || dye_print_fabrics_status === 'Not applicable') &&
      (thread_details_status === 'Yes' || thread_details_status === 'Not applicable');

    await connection.query(
      `INSERT INTO order_sample_checklists
       (order_id, dye_print_fabrics_status, dye_print_fabrics_remark, thread_details_status, thread_details_remark, completed_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
       dye_print_fabrics_status = VALUES(dye_print_fabrics_status),
       dye_print_fabrics_remark = VALUES(dye_print_fabrics_remark),
       thread_details_status = VALUES(thread_details_status),
       thread_details_remark = VALUES(thread_details_remark),
       completed_at = VALUES(completed_at)`,
      [
        orderId,
        dye_print_fabrics_status,
        dye_print_fabrics_remark,
        thread_details_status,
        thread_details_remark,
        isCompleted ? new Date() : null
      ]
    );

    if (isCompleted) {
      await connection.query(
        `UPDATE merchandiser_todos SET status = 'COMPLETED' WHERE order_id = ? AND todo_type = 'SAMPLE_CHECKLIST'`,
        [orderId]
      );
    } else {
      await connection.query(
        `UPDATE merchandiser_todos SET status = 'ACTIVE' WHERE order_id = ? AND todo_type = 'SAMPLE_CHECKLIST'`,
        [orderId]
      );
    }

    await connection.commit();
    res.json({ success: true, completed: isCompleted, message: 'Sample checklist updated.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 5. Save & Get Process Flow (Sequential + Parallel)
exports.getProcessFlow = async (req, res) => {
  try {
    const { orderId } = req.params;
    const [rows] = await pool.query(
      'SELECT * FROM order_process_flows WHERE order_id = ? ORDER BY step_number ASC, id ASC',
      [orderId]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.saveProcessFlow = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { orderId } = req.params;
    const { steps = [] } = req.body; // [{ step_number, process_name }]

    await connection.query(
      `DELETE FROM order_process_flows WHERE order_id = ? AND stage = 'PENDING_START'`,
      [orderId]
    );

    for (const st of steps) {
      await connection.query(
        `INSERT INTO order_process_flows (order_id, step_number, process_name, stage)
         VALUES (?, ?, ?, 'PENDING_START')`,
        [orderId, st.step_number, st.process_name]
      );
    }

    await connection.commit();
    const [saved] = await pool.query(
      'SELECT * FROM order_process_flows WHERE order_id = ? ORDER BY step_number ASC, id ASC',
      [orderId]
    );
    res.json({ success: true, data: saved });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 6. Start Order Workflow (Activates Step 1 processes -> CREATE_PO)
exports.startOrderWorkflow = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { orderId } = req.params;

    const [orders] = await connection.query('SELECT * FROM sales_orders WHERE id = ?', [orderId]);
    if (!orders.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    const order = orders[0];

    const [flows] = await connection.query(
      'SELECT * FROM order_process_flows WHERE order_id = ? ORDER BY step_number ASC, id ASC',
      [orderId]
    );
    if (!flows.length) {
      await connection.rollback();
      return res.status(400).json({ success: false, message: 'Please configure at least one process in the flow before starting.' });
    }

    const firstStepNumber = flows[0].step_number;
    const firstStepProcesses = flows.filter((f) => f.step_number === firstStepNumber);

    await connection.query(
      `UPDATE sales_orders SET workflow_started = TRUE, workflow_started_at = NOW(), status = 'In Production' WHERE id = ?`,
      [orderId]
    );

    for (const proc of firstStepProcesses) {
      await connection.query(
        `UPDATE order_process_flows SET stage = 'CREATE_PO', started_at = NOW() WHERE id = ?`,
        [proc.id]
      );

      await connection.query(
        `INSERT INTO merchandiser_todos
         (order_id, style_name, merchandiser_id, merchandiser_name, flow_step_id, todo_type, stage, title, description, status)
         VALUES (?, ?, ?, ?, ?, 'PROCESS_STAGE', 'CREATE_PO', ?, ?, 'ACTIVE')`,
        [
          orderId,
          order.style_name,
          order.allocated_merchandiser_id,
          order.allocated_merchandiser_name || 'Merchandiser',
          proc.id,
          `Create ${proc.process_name} PO for "${order.style_name}"`,
          `Step ${proc.step_number}: Create Purchase Order / Process PO for ${proc.process_name}.`
        ]
      );
    }

    await connection.commit();
    res.json({ success: true, message: 'Order workflow started. First step To-Dos created.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 7. Advance Process Stage (7-Stage Automated Lifecycle + Snooze + Next Step Trigger)
exports.advanceProcessStage = async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { flowId } = req.params;
    const {
      action, // 'CREATE_PO', 'SNOOZE_DISPATCH', 'ENTER_DISPATCH_DATE', 'ENTER_EXPECTED_DATE', 'FOLLOWED_UP', 'MARK_GRN_FULL', 'MARK_QC_OK'
      linked_po_id,
      po_dispatch_date,
      expected_receiving_date,
      snooze_days,
      snooze_until,
      grn_id,
      qc_status
    } = req.body;

    const [flows] = await connection.query('SELECT * FROM order_process_flows WHERE id = ?', [flowId]);
    if (!flows.length) {
      await connection.rollback();
      return res.status(404).json({ success: false, message: 'Process step not found.' });
    }
    const flow = flows[0];
    const [orders] = await connection.query('SELECT * FROM sales_orders WHERE id = ?', [flow.order_id]);
    const order = orders[0];

    let nextStage = flow.stage;
    let todoTitle = '';
    let todoDesc = '';
    let todoStatus = 'ACTIVE';
    let todoDueDate = null;
    let todoSnoozeUntil = null;

    if (action === 'CREATE_PO') {
      nextStage = 'DISPATCH_PENDING';
      await connection.query(
        `UPDATE order_process_flows SET stage = ?, linked_po_id = ? WHERE id = ?`,
        [nextStage, linked_po_id || `PO-${Date.now().toString().slice(-4)}`, flowId]
      );
      todoTitle = `Dispatch of ${flow.process_name} PO (${linked_po_id || 'Pending'}) is pending — "${order.style_name}"`;
      todoDesc = 'Enter PO Dispatch Date once dispatched, or set a custom reminder (3 days / 7 days).';
    } else if (action === 'SNOOZE_DISPATCH') {
      const targetDate = snooze_until || addDaysStr(null, snooze_days || 3);
      await connection.query(`UPDATE order_process_flows SET snooze_until = ? WHERE id = ?`, [targetDate, flowId]);
      await connection.query(
        `UPDATE merchandiser_todos SET status = 'SNOOZED', snooze_until = ? WHERE flow_step_id = ? AND status != 'COMPLETED'`,
        [targetDate, flowId]
      );
      await connection.commit();
      return res.json({ success: true, message: `Reminder snoozed until ${targetDate}` });
    } else if (action === 'ENTER_DISPATCH_DATE') {
      nextStage = 'EXPECTED_DATE_PENDING';
      await connection.query(
        `UPDATE order_process_flows SET stage = ?, po_dispatch_date = ?, snooze_until = NULL WHERE id = ?`,
        [nextStage, po_dispatch_date, flowId]
      );
      todoTitle = `When are you expecting ${flow.process_name} to come? — "${order.style_name}"`;
      todoDesc = `PO Dispatched on ${po_dispatch_date}. Please enter Expected Date of Receiving.`;
    } else if (action === 'ENTER_EXPECTED_DATE') {
      nextStage = 'FOLLOWUP_PENDING';
      const reminderStart = addDaysStr(expected_receiving_date, -2);
      await connection.query(
        `UPDATE order_process_flows SET stage = ?, expected_receiving_date = ? WHERE id = ?`,
        [nextStage, expected_receiving_date, flowId]
      );
      todoTitle = `Have you followed up for ${flow.process_name}? Expected in 2 days (${expected_receiving_date}) — "${order.style_name}"`;
      todoDesc = `Follow up with vendor/dyer and create GRN once material is received in full.`;
      todoDueDate = reminderStart;
    } else if (action === 'MARK_GRN_FULL') {
      nextStage = 'QC_PENDING';
      await connection.query(
        `UPDATE order_process_flows SET stage = ?, grn_id = ? WHERE id = ?`,
        [nextStage, grn_id || `GRN-${Date.now().toString().slice(-4)}`, flowId]
      );
      todoTitle = `Do QC for ${flow.process_name} (GRN Full Received) — "${order.style_name}"`;
      todoDesc = `Material received in full (${grn_id || 'GRN'}). Complete Quality Check.`;
    } else if (action === 'MARK_QC_OK') {
      nextStage = 'COMPLETED';
      await connection.query(
        `UPDATE order_process_flows SET stage = 'COMPLETED', qc_status = ?, completed_at = NOW() WHERE id = ?`,
        [qc_status || 'OK', flowId]
      );
      await connection.query(
        `UPDATE merchandiser_todos SET status = 'COMPLETED' WHERE flow_step_id = ?`,
        [flowId]
      );

      // Check if all parallel processes in this step_number are completed, or trigger next step_number
      const [sameStep] = await connection.query(
        `SELECT * FROM order_process_flows WHERE order_id = ? AND step_number = ?`,
        [flow.order_id, flow.step_number]
      );
      const allSameStepDone = sameStep.every((s) => s.stage === 'COMPLETED');

      if (allSameStepDone) {
        const [nextSteps] = await connection.query(
          `SELECT * FROM order_process_flows WHERE order_id = ? AND step_number > ? ORDER BY step_number ASC, id ASC`,
          [flow.order_id, flow.step_number]
        );
        if (nextSteps.length > 0) {
          const nextStepNum = nextSteps[0].step_number;
          const nextProcs = nextSteps.filter((s) => s.step_number === nextStepNum && s.stage === 'PENDING_START');
          for (const np of nextProcs) {
            await connection.query(
              `UPDATE order_process_flows SET stage = 'CREATE_PO', started_at = NOW() WHERE id = ?`,
              [np.id]
            );
            await connection.query(
              `INSERT INTO merchandiser_todos
               (order_id, style_name, merchandiser_id, merchandiser_name, flow_step_id, todo_type, stage, title, description, status)
               VALUES (?, ?, ?, ?, ?, 'PROCESS_STAGE', 'CREATE_PO', ?, ?, 'ACTIVE')`,
              [
                flow.order_id,
                order.style_name,
                order.allocated_merchandiser_id,
                order.allocated_merchandiser_name || 'Merchandiser',
                np.id,
                `Create ${np.process_name} PO for "${order.style_name}"`,
                `Step ${np.step_number}: Previous step QC OK. Create PO for ${np.process_name}.`
              ]
            );
          }
        } else {
          await connection.query(`UPDATE sales_orders SET status = 'Completed' WHERE id = ?`, [flow.order_id]);
        }
      }

      await connection.commit();
      return res.json({ success: true, message: 'QC marked OK and next process step triggered.' });
    }

    // Update existing To-Do for this flow step
    await connection.query(
      `UPDATE merchandiser_todos
       SET stage = ?, title = ?, description = ?, status = ?, due_date = ?, snooze_until = ?
       WHERE flow_step_id = ? AND status != 'COMPLETED'`,
      [nextStage, todoTitle, todoDesc, todoStatus, todoDueDate, todoSnoozeUntil, flowId]
    );

    await connection.commit();
    res.json({ success: true, stage: nextStage, message: 'Process stage updated.' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    connection.release();
  }
};

// 8. Get Active To-Dos for a Merchandiser
exports.getTodos = async (req, res) => {
  try {
    const { merchandiser_name } = req.query;
    let sql = `SELECT * FROM merchandiser_todos WHERE status != 'COMPLETED'`;
    const params = [];
    if (merchandiser_name) {
      sql += ' AND merchandiser_name = ?';
      params.push(merchandiser_name);
    }
    sql += ' ORDER BY created_at DESC';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// 9. Get Notifications & Mark Read
exports.getNotifications = async (req, res) => {
  try {
    const { user_name } = req.query;
    let sql = 'SELECT * FROM merchandiser_notifications';
    const params = [];
    if (user_name) {
      sql += ' WHERE user_name = ?';
      params.push(user_name);
    }
    sql += ' ORDER BY created_at DESC LIMIT 50';
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.markNotificationRead = async (req, res) => {
  try {
    const { id } = req.params;
    await pool.query('UPDATE merchandiser_notifications SET is_read = TRUE WHERE id = ?', [id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
