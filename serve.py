import os, http.server
os.chdir(os.path.dirname(os.path.abspath(__file__)))
http.server.HTTPServer(('', 4201), http.server.SimpleHTTPRequestHandler).serve_forever()
