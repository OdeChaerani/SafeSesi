"""Tes tidak boleh bergantung pada backend/.env milik mesin masing-masing."""
from core.config import Settings

# Settings dibuat saat pertama dipakai (get_settings), jadi ini cukup dipasang sebelum itu.
Settings.model_config["env_file"] = None
