/** Satu-satunya catatan di tab Suara & wajah, di atas kartu pertama; bagian lain tidak mengulang penafian. */
export default function ObservationNote() {
  return (
    <aside className="ss-fade-up flex items-start gap-2.5 rounded-xl bg-[#ede9fe] p-3">
      <span className="material-symbols-outlined !text-[20px] text-[#352f55]" aria-hidden="true">error</span>
      <p className="text-xs text-[#352f55]">
        Ini hanya pengamatan, tidak memengaruhi skor MITI. Ekspresi adalah perkiraan tampilan wajah, bukan emosi yang dirasakan. Kekuatan suara dapat dipengaruhi mikrofon dan jarak.
      </p>
    </aside>
  )
}
