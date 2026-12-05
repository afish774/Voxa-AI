import express from 'express';
import mongoose from 'mongoose';
import Reminder from '../models/Reminder.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// 📋 GET /api/reminders — List active reminders for the logged-in user
router.get('/', protect, async (req, res) => {
    try {
        const reminders = await Reminder.find({ user: req.user._id, completed: { $ne: true } })
            .sort({ dueAt: 1, createdAt: -1 })
            .limit(30)
            .lean();
        res.json(reminders);
    } catch (error) {
        console.error('Fetch Reminders Error:', error);
        res.status(500).json({ error: 'Failed to fetch reminders' });
    }
});

// 🔔 GET /api/reminders/due — Atomically fetch & mark due reminders as notified
router.get('/due', protect, async (req, res) => {
    try {
        const now = new Date();
        const due = await Reminder.find({
            user: req.user._id,
            completed: { $ne: true },
            notified: { $ne: true },
            dueAt: { $ne: null, $lte: now },
        })
            .sort({ dueAt: 1 })
            .limit(10)
            .lean();

        if (due.length > 0) {
            const ids = due.map((r) => r._id);
            await Reminder.updateMany({ _id: { $in: ids } }, { $set: { notified: true } });
        }

        res.json({ reminders: due });
    } catch (error) {
        console.error('Due Reminders Error:', error);
        res.status(500).json({ error: 'Failed to check due reminders' });
    }
});

// ✅ PATCH /api/reminders/:id/complete — Mark a reminder completed/dismissed
router.patch('/:id/complete', protect, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid reminder ID' });
        }
        const updated = await Reminder.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { $set: { completed: true, notified: true } },
            { new: true }
        ).lean();
        if (!updated) return res.status(404).json({ error: 'Reminder not found' });
        res.json({ success: true, reminder: updated });
    } catch (error) {
        console.error('Complete Reminder Error:', error);
        res.status(500).json({ error: 'Failed to update reminder' });
    }
});

// 🗑️ DELETE /api/reminders/:id
router.delete('/:id', protect, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid reminder ID' });
        }
        const deleted = await Reminder.findOneAndDelete({ _id: req.params.id, user: req.user._id });
        if (!deleted) return res.status(404).json({ error: 'Reminder not found' });
        res.json({ success: true });
    } catch (error) {
        console.error('Delete Reminder Error:', error);
        res.status(500).json({ error: 'Failed to delete reminder' });
    }
});

export default router;
