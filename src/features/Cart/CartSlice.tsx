import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import {
  createCart,
  getCart,
  fetchCartItems,
  addItemToCart,
  updateCartItems,
  deleteCartItem,
  deleteAllCartItems,
  cartVoid,
  cartSent,
  transferCartitemsAction,
  updateCart,
  addQtyCart,
  removeQtyCart,
  updateCartItemQty,
} from "./CartActions";
import { getCurrentVatConfig } from "@utils/taxConfig";

interface CartDetails {
  _id: string;
  table_id: { _id: string; name: string };
  created_by: { _id: string; username: string };
  served_by?: Array<{ _id: string; username: string } | string>;
  staff_earnings?: Array<{ staff_id: string; amount: number; _id?: string }>;
  items: string[];
  order_no: string;
  status: string;
  pending_print?: boolean;
  discount: number;
  discount_type: string;
  tip_amount: number;
  tip_type: string;
  clientPin: string;
  clientName: string;
  createdAt: string;
  updatedAt: string;
  __v: number;
  // KRA eTIMS signature, set when the bill is signed from the print modal
  etr_enabled?: boolean;
  digitax?: Record<string, any> | null;
  etims_signed_total?: number | null;
  etims_signed_fingerprint?: string | null;
  etims_last_error?: string | null;
  etims_last_error_at?: string | null;
  // The API says this company can generate ETRs (tenant eTIMS switched on)
  etims_enabled?: boolean;
}

interface CartItem {
  _id: string;
  name: string;
  cartId: string | undefined;
  productId: string;
  product_id: string;
  quantity: number;
  price: number;        // ← UNIT price (price of one unit)
  vat_type: "STANDARD" | "ZERO" | "EXEMPT" | "NONE";
  variant_id?: string | null;
  variant_name?: string | null;
  addons?: string[];
}

interface CartState {
  cartDetails: CartDetails;
  cartItems: CartItem[];
  subtotal: number;
  totalVatAmount: number;
  grandTotal: number;
  loading: boolean;
  error: string | null;
  transferState: boolean;
}

const initialState: CartState = {
  cartDetails: {
    _id: "",
    table_id: { _id: "", name: "" },
    created_by: { _id: "", username: "" },
    served_by: undefined,
    items: [],
    order_no: "",
    status: "",
    createdAt: "",
    discount: 0,
    discount_type: "",
    tip_amount: 0,
    tip_type: "",
    clientPin: "N/A",
    clientName: "N/A",
    updatedAt: "",
    __v: 0,
  },
  cartItems: [],
  subtotal: 0,
  totalVatAmount: 0,
  grandTotal: 0,
  loading: false,
  error: null,
  transferState: false,
};

// ── DATA MODEL ────────────────────────────────────────────────────────────────
// item.price    = UNIT price (cost of a single unit of the product)
// item.quantity = number of units ordered
// line total    = item.price * item.quantity   ← computed here, never stored
// ─────────────────────────────────────────────────────────────────────────────
// Totals for any set of cart lines (e.g. only the items already sent) —
// the same rules the store uses for the whole cart.
export const computeCartTotals = (
  items: Array<Pick<CartItem, "price" | "quantity" | "vat_type">>,
  cartDetails: Pick<CartDetails, "discount" | "discount_type" | "tip_amount" | "tip_type">
) => {
  // Branch VAT takes priority over the business-wide (tenant) VAT
  const vat = getCurrentVatConfig();
  const VAT_ENABLED = vat.enabled;
  const VAT_MODE = vat.mode;
  const VAT_RATE = vat.rate;

  let subtotal = 0;
  let totalVatAmount = 0;
  let grossTotal = 0;

  items.forEach((item) => {
    // item.price is the UNIT price — multiply by quantity to get line total
    const unitPrice = typeof item.price === "string" ? parseFloat(item.price) : (item.price || 0);
    const quantity = typeof item.quantity === "string" ? parseFloat(item.quantity) : (item.quantity || 1);

    const linePrice = unitPrice * quantity;   // ← line total

    const isVatApplicable = VAT_ENABLED && item.vat_type === "STANDARD";

    let lineNet = linePrice;
    let lineVat = 0;
    let lineGross = linePrice;

    if (isVatApplicable) {
      if (VAT_MODE === "INCLUSIVE") {
        // price already contains VAT — extract net and VAT
        lineNet = linePrice / (1 + VAT_RATE);
        lineVat = linePrice - lineNet;
        lineGross = linePrice;
      } else {
        // EXCLUSIVE — price is net, VAT added on top
        lineNet = linePrice;
        lineVat = lineNet * VAT_RATE;
        lineGross = lineNet + lineVat;
      }
    }

    subtotal += lineNet;
    totalVatAmount += lineVat;
    grossTotal += lineGross;
  });

  // ── Discount ──────────────────────────────────────────────────────────────
  let discountAmount = 0;
  if (cartDetails.discount && cartDetails.discount > 0) {
    const discountBase = VAT_MODE === "INCLUSIVE" ? grossTotal : subtotal;
    discountAmount =
      cartDetails.discount_type === "percentage"
        ? discountBase * (cartDetails.discount / 100)
        : cartDetails.discount;
    discountAmount = Math.min(discountAmount, discountBase);
  }

  let grandTotal = 0;
  let displayVat = 0;

  if (VAT_MODE === "INCLUSIVE") {
    grandTotal = grossTotal - discountAmount;
    displayVat = grossTotal * (VAT_RATE / (1 + VAT_RATE));
  } else {
    const discountedNet = subtotal - discountAmount;
    const vatRatio = subtotal > 0 ? discountedNet / subtotal : 1;
    displayVat = totalVatAmount * vatRatio;
    grandTotal = discountedNet + displayVat;
  }

  // ── Tip applied on grandTotal after discount ──────────────────────────────
  if (cartDetails.tip_amount && cartDetails.tip_amount > 0) {
    const tipAmount =
      cartDetails.tip_type === "percentage"
        ? grandTotal * (cartDetails.tip_amount / 100)
        : cartDetails.tip_amount;
    grandTotal += tipAmount;
  }

  return {
    subtotal: parseFloat((VAT_MODE === "INCLUSIVE" ? grossTotal : subtotal).toFixed(2)),
    totalVatAmount: parseFloat(displayVat.toFixed(2)),
    grandTotal: parseFloat(grandTotal.toFixed(2)),
  };
};

const calculateTotals = (state: CartState) => {
  const totals = computeCartTotals(state.cartItems, state.cartDetails);
  state.subtotal = totals.subtotal;
  state.totalVatAmount = totals.totalVatAmount;
  state.grandTotal = totals.grandTotal;
};

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    addItem(state, action: PayloadAction<CartItem>) {
      const existingItem = state.cartItems.find(
        (item) => item.productId === action.payload.productId
      );
      if (existingItem) {
        existingItem.quantity += action.payload.quantity;
      } else {
        state.cartItems.push(action.payload);
      }
      calculateTotals(state);
    },
    subtractItem(state, action: PayloadAction<CartItem>) {
      const existingItem = state.cartItems.find(
        (item) => item.productId === action.payload.productId
      );
      if (existingItem) {
        if (existingItem.quantity > 1) {
          existingItem.quantity -= action.payload.quantity;
        } else {
          state.cartItems = state.cartItems.filter(
            (item) => item.productId !== action.payload.productId
          );
        }
        calculateTotals(state);
      }
    },
    removeCartItem(state, action: PayloadAction<string>) {
      state.cartItems = state.cartItems.filter(
        (item) => item.productId !== action.payload
      );
      calculateTotals(state);
    },
    // Re-run totals with the current VAT settings (e.g. once the branch's
    // tax settings have loaded).
    recalculateTotals(state) {
      calculateTotals(state);
    },
    // Store the KRA eTIMS fields returned when the bill is signed/refreshed
    setCartEtims(
      state,
      action: PayloadAction<{
        cartId: string;
        etr_enabled: boolean;
        digitax: Record<string, any> | null;
        etims_signed_total: number | null;
        etims_signed_fingerprint: string | null;
        etims_last_error?: string | null;
        etims_last_error_at?: string | null;
      }>
    ) {
      const { cartId, ...fields } = action.payload;
      if (state.cartDetails?._id !== cartId) return;
      state.cartDetails = { ...state.cartDetails, ...fields };
    },
    clearcart(state) {
      state.cartDetails = initialState.cartDetails;
      state.cartItems = initialState.cartItems;
      state.subtotal = 0;
      state.totalVatAmount = 0;
      state.grandTotal = 0;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(createCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(createCart.fulfilled, (state) => { state.loading = false; })
      .addCase(createCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(getCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(getCart.fulfilled, (state, action) => {
        state.loading = false;
        state.cartDetails = action.payload;
        state.cartDetails.clientPin = action.payload.client_pin;
        state.cartDetails.clientName = action.payload.client_name;
        state.cartDetails.served_by = action.payload.served_by ?? undefined;
        state.cartItems = action.payload.items.map((item: any) => ({
          ...item,
          // Custom (Miscellaneous) items carry no VAT — the API prices them
          // the same way when it checks the order amount.
          vat_type: item.product_type === "Miscellaneous"
            ? (action.payload.vat_enabled ? (item.vat_type || "STANDARD") : "NONE")
            : (item.product_id?.vat_type || "STANDARD"),
        }));
        calculateTotals(state);
      })
      .addCase(getCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(fetchCartItems.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(fetchCartItems.fulfilled, (state, action) => {
        state.loading = false;
        state.cartItems = action.payload as any;
        calculateTotals(state);
      })
      .addCase(fetchCartItems.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(addItemToCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(addItemToCart.fulfilled, (state) => { state.loading = false; })
      .addCase(addItemToCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(updateCartItems.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(updateCartItems.fulfilled, (state, action) => {
        state.loading = false;
        const updatedData = action.payload;
        const index = state.cartItems.findIndex((i: any) => i._id === updatedData._id);
        if (index !== -1) state.cartItems[index] = updatedData;
        calculateTotals(state);
      })
      .addCase(updateCartItems.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(updateCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(updateCart.fulfilled, (state, action) => {
        state.loading = false;
        state.cartDetails = {
          ...state.cartDetails,
          ...action.payload,
          served_by: action.payload.served_by ?? state.cartDetails.served_by,
        };
        calculateTotals(state);
      })
      .addCase(updateCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(deleteCartItem.fulfilled, (state, action) => {
        state.loading = false;
        const idx = state.cartItems.findIndex((item) => item._id === action.payload._id);
        if (idx !== -1) state.cartItems.splice(idx, 1);
        calculateTotals(state);
      })
      .addCase(deleteCartItem.rejected, (state, action) => { state.error = action.error as string; })

      .addCase(deleteAllCartItems.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(deleteAllCartItems.fulfilled, (state) => { state.loading = false; state.cartItems = []; calculateTotals(state); })
      .addCase(deleteAllCartItems.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(cartSent.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(cartSent.fulfilled, (state) => { state.loading = false; })
      .addCase(cartSent.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(cartVoid.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(cartVoid.fulfilled, (state) => { state.loading = false; })
      .addCase(cartVoid.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(transferCartitemsAction.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(transferCartitemsAction.fulfilled, (state, action) => {
        state.loading = false;
        const allExist = action.payload.products?.every((itemId: string) =>
          state.cartItems?.some((cartItem) => cartItem?._id === itemId)
        );
        if (allExist) { state.cartItems = []; state.transferState = true; }
        calculateTotals(state);
      })
      .addCase(transferCartitemsAction.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
        state.transferState = false;
      })

      .addCase(addQtyCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(addQtyCart.fulfilled, (state, action) => {
        state.loading = false;
        const updatedItem = action.payload;
        const index = state.cartItems.findIndex((i: any) => i._id === updatedItem._id);
        if (index !== -1) state.cartItems[index] = updatedItem;
        calculateTotals(state);
      })
      .addCase(addQtyCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(removeQtyCart.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(removeQtyCart.fulfilled, (state, action) => {
        state.loading = false;
        const updatedItem = action.payload;
        const index = state.cartItems.findIndex((i: any) => i._id === updatedItem._id);
        if (index !== -1) state.cartItems[index] = updatedItem;
        calculateTotals(state);
      })
      .addCase(removeQtyCart.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; })

      .addCase(updateCartItemQty.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(updateCartItemQty.fulfilled, (state) => { state.loading = false; })
      .addCase(updateCartItemQty.rejected, (state, action) => { state.loading = false; state.error = action.payload as string; });
  },
});

export const { removeCartItem, addItem, subtractItem, clearcart, recalculateTotals, setCartEtims } = cartSlice.actions;

export default cartSlice.reducer;