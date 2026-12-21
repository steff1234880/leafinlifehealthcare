import mongoose from 'mongoose';
import { Product } from './Product.js';

const clean = (value) => String(value ?? '').trim().toLowerCase();

/** The size a customer asked for, or undefined when the product no longer has it. */
export function findRequestedVariant(variants, size, id) {
  return (
    (clean(size) && variants.find((v) => clean(v.size) === clean(size))) ||
    (clean(id) && variants.find((v) => clean(v.id) === clean(id))) ||
    undefined
  );
}

/** Refuse an order for a size that does not exist, instead of selling another size. */
export function unknownVariantError(product, size) {
  return Object.assign(
    new Error(
      `The selected size${size ? ` (${size})` : ''} of "${product.name}" is no longer available. Please remove it from your cart and add it again.`
    ),
    { statusCode: 400 }
  );
}

/**
 * Write the stock of one product, or of exactly one of its sizes, in a single database
 * step, so simultaneous orders cannot overwrite each other. Other sizes are never
 * changed; the product total is the sum of its sizes. Returns the updated product, or
 * null when the product or size does not exist (nothing is changed then).
 */
async function writeStock(productId, size, id, newStock) {
  const byId = mongoose.isValidObjectId(productId) ? await Product.findById(productId).lean() : null;
  const product = byId || (await Product.findOne({ slug: clean(productId) }).lean());
  if (!product) return null;

  const options = { returnDocument: 'after', updatePipeline: true };
  if (!product.variants?.length) {
    return Product.findOneAndUpdate({ _id: product._id }, [{ $set: { stock: newStock('$stock') } }], options);
  }

  // The ID stays the same when a size is renamed, so it is checked first here
  const target = findRequestedVariant(product.variants, '', id) || findRequestedVariant(product.variants, size, '');
  if (!target) return null;
  const isTarget = { $and: [{ $eq: ['$$v.id', target.id] }, { $eq: ['$$v.size', target.size] }] };
  return Product.findOneAndUpdate(
    { _id: product._id, variants: { $elemMatch: { id: target.id, size: target.size } } },
    [
      {
        $set: {
          variants: {
            $map: {
              input: '$variants',
              as: 'v',
              in: { $cond: [isTarget, { $mergeObjects: ['$$v', { stock: newStock('$$v.stock') }] }, '$$v'] },
            },
          },
        },
      },
      { $set: { stock: { $sum: '$variants.stock' } } },
    ],
    options
  );
}

/** Add to (or, with a negative quantity, take from) the stock of an order item's exact size. */
export async function adjustItemStock(item, deltaQty) {
  const updated = await writeStock(item.productId, item.variant, item.variantId, (current) => ({
    $max: [0, { $add: [{ $ifNull: [current, 0] }, Number(deltaQty)] }],
  }));
  if (!updated) {
    console.warn(`[Stock] Not changed: product ${item.productId} "${item.variant || ''}" was not found`);
  }
}

/** Set the stock of one size to an exact number (admin). */
export function setVariantStock(productId, variantId, stock) {
  return writeStock(productId, '', variantId, () => Number(stock));
}
