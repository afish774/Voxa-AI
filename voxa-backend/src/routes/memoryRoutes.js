import express from 'express';
import mongoose from 'mongoose';
import { Fact } from '../services/memory.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// 🧠 GET: Fetch all saved memories for the logged-in user
router.get('/', protect, async (req, res) => {
    try {
        // We use .select('-embedding') so we don't send massive arrays of 384 numbers to the frontend!
        const facts = await Fact.find({ user: req.user._id })
            .select('-embedding')
            .sort({ timestamp: -1 })
            .lean();
        res.json(facts);
    } catch (error) {
        console.error("Fetch Memories Error:", error);
        res.status(500).json({ error: "Failed to fetch memories" });
    }
});

// 🗑️ DELETE: Remove a specific memory by its MongoDB ID
router.delete('/:id', protect, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: "Invalid memory ID" });
        }

        // We include user: req.user._id to ensure a hacker can't delete someone else's memory
        const deleted = await Fact.findOneAndDelete({ _id: req.params.id, user: req.user._id });
        if (!deleted) {
            return res.status(404).json({ error: "Memory not found" });
        }

        res.json({ success: true, message: "Memory erased." });
    } catch (error) {
        console.error("Delete Memory Error:", error);
        res.status(500).json({ error: "Failed to delete memory" });
    }
});

export default router;