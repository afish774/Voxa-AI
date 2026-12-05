import mongoose from 'mongoose';

const reminderSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    task: { type: String, required: true },
    dueAt: { type: Date, default: null },
    notified: { type: Boolean, default: false },
    completed: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
});

reminderSchema.index({ user: 1, createdAt: -1 });
reminderSchema.index({ user: 1, notified: 1, completed: 1, dueAt: 1 });

export default mongoose.model('Reminder', reminderSchema);
