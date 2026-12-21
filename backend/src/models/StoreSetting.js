import mongoose from 'mongoose';

/** Store settings an admin can change, one document per setting (e.g. _id "cod"). */
const storeSettingSchema = new mongoose.Schema(
  {
    _id: { type: String },
    enabled: { type: Boolean, required: true },
  },
  {
    timestamps: true,
    collection: 'store_settings',
  }
);

export const StoreSetting =
  mongoose.models.StoreSetting || mongoose.model('StoreSetting', storeSettingSchema);
