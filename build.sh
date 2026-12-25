#!/bin/sh
# Đóng gói lại máy chủ sau khi sửa azure/. Push xong thì Restart Function App.
cd "$(dirname "$0")/azure" && rm -f dist/quy-azure.zip && zip -qX dist/quy-azure.zip host.json core.js tables.js quy/function.json quy/index.js
