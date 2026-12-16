// Dimuat lewat Vite SSR supaya React yang dipakai komponen dan perender satu salinan.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

export const renderFace = (Component, props) => renderToStaticMarkup(createElement(Component, props))
