"""Pintu masuk Hugging Face Space (SDK Gradio, ZeroGPU): menjalankan FastAPI SafeSesi apa adanya.

ZeroGPU mewajibkan satu fungsi @spaces.GPU, dan Gradio wajib terpasang; fungsi di bawah hanya pelengkap
syarat itu. Tidak dipakai di Vercel maupun Docker (keduanya memakai main.py).
"""
import os

os.environ["GRADIO_SSR_MODE"] = "false"  # SSR Gradio butuh Node dan tidak ada gunanya untuk API

import gradio as gr
import spaces
import uvicorn

from main import app as api


@spaces.GPU
def _gpu_placeholder():
    return "ok"


# Rute /api/... milik FastAPI didaftarkan lebih dulu, jadi Gradio di "/" tidak menimpanya.
app = gr.mount_gradio_app(api, gr.Interface(_gpu_placeholder, [], "text"), path="/", ssr_mode=False)

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=7860)
