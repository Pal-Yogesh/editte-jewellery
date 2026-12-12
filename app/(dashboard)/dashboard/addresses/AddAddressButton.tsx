"use client";
import { useCallback, useEffect, useState } from "react";
import AddressForm from "./AddressForm";

export default function AddAddressButton() {
  const [open, setOpen] = useState(false);
  // Bumped on every open so the form remounts empty each time.
  const [formKey, setFormKey] = useState(0);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFormKey((k) => k + 1);
          setOpen(true);
        }}
        className="shrink-0 bg-cacao text-white text-xs tracking-[0.18em] uppercase px-5 py-3 hover:bg-sage hover:text-cacao transition-colors"
      >
        + Add Address
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-address-title"
        >
          <div
            className="relative w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-xl p-6 md:p-8"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="absolute top-4 right-4 text-ink/40 hover:text-cacao text-xl leading-none"
            >
              ×
            </button>
            <h2 id="add-address-title" className="font-heading text-cacao text-xl mb-6">
              Add new address
            </h2>
            <AddressForm key={formKey} onCancel={close} onSuccess={close} />
          </div>
        </div>
      )}
    </>
  );
}
