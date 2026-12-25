# -*- coding: utf-8 -*-
from __future__ import unicode_literals
import uno
import urllib.request
import json
import os
import subprocess
import socket

def get_lmstudio_output(prompt, port):
    """Function to get output from LMStudio using a specific model"""
    lmstudio_url = f"http://localhost:{port}/v1/chat/completions"

    payload = json.dumps({
        "messages": [
            {
                "role": "user",
                "content": prompt
            }
        ]
    }).encode('utf-8')

    req = urllib.request.Request(lmstudio_url, data=payload, headers={'Content-Type': 'application/json'})

    try:
        with urllib.request.urlopen(req) as response:
            if response.status == 200:
                response_data = response.read()
                json_response = json.loads(response_data)

                content = json_response['choices'][0]['message']['content']
                return content
            else:
                return 'Error retrieving output: {}'.format(response.status)
    except Exception as e:
        return 'Exception occurred: {}'.format(str(e))


def write_to_desktop(filename, content):
    """Writes content to a file on the desktop"""
    desktop_path = os.path.join(os.path.expanduser("~"), "Documents", filename)
    with open(desktop_path, 'w', encoding='utf-8') as file:
        file.write(content)


# --- Fiction Studio web GUI integration (added 2026-12-25) ---
# The dialog's "Open Fiction Studio" button (and the auto-launch on dialog
# open) start the local Fiction Studio web app if needed and open it.
FICTIONTOOLS_DIR = r"C:\repositories\NorthCarolinaUSAChapter_LibreToolsAIAssistantPlugin_AdditionalFictionTools\fictiontools"
FICTIONTOOLS_LAUNCHER = os.path.join(FICTIONTOOLS_DIR, "launch_fictiontools.bat")
FICTIONTOOLS_PORTFILE = os.path.join(os.path.expanduser("~"), "Documents", "FictionTools", "data", "server_port.txt")


def _fiction_studio_port():
    """Port the Fiction Studio server is listening on (from its port file)."""
    try:
        with open(FICTIONTOOLS_PORTFILE, 'r', encoding='utf-8') as f:
            return int(f.read().strip())
    except Exception:
        return 8765  # server.py's first-choice port


def _fiction_studio_running():
    try:
        s = socket.create_connection(("127.0.0.1", _fiction_studio_port()), timeout=0.5)
        s.close()
        return True
    except Exception:
        return False


def launch_fiction_studio():
    """Open the Fiction Studio web GUI, starting its server if needed."""
    if _fiction_studio_running():
        os.startfile("http://127.0.0.1:%d" % _fiction_studio_port())
        return
    if os.path.exists(FICTIONTOOLS_LAUNCHER):
        CREATE_NO_WINDOW = 0x08000000
        subprocess.Popen([os.environ.get("COMSPEC", "cmd.exe"), "/c", FICTIONTOOLS_LAUNCHER],
                         creationflags=CREATE_NO_WINDOW)
    else:
        # Launcher not found: hope a server is (or will be) on the default port.
        os.startfile("http://127.0.0.1:%d" % _fiction_studio_port())


class _FictionStudioListener:
    """XActionListener for the PB_FictionStudio dialog button.

    pyuno refuses to convert a plain Python object where a UNO interface is
    expected ("Couldn't convert ... to a UNO type"); the object must speak
    the UNO-object protocol (getTypes/queryInterface/retain/release).
    Verified against LibreOffice 26.8: with this protocol the button's
    action events reach actionPerformed().
    """

    _INTERFACES = ("com.sun.star.awt.XActionListener",
                   "com.sun.star.lang.XEventListener",
                   "com.sun.star.uno.XInterface")

    def getTypes(self):
        types = []
        for name in self._INTERFACES:
            try:
                types.append(uno.getTypeByName(name))
            except Exception:
                pass
        return tuple(types)

    def queryInterface(self, t):
        try:
            name = t.getName()
        except Exception:
            name = None
        return self if name in self._INTERFACES else None

    def retain(self):
        pass

    def release(self):
        pass

    def actionPerformed(self, ev):
        try:
            launch_fiction_studio()
        except Exception as e:
            print("Fiction Studio launch failed: %s" % e)

    def disposing(self, ev):
        pass


def PythonApi(prompt, length_option, perspective_option, voice_type,  port):
    """Generates content from LMStudio using the selected model and writes it to a file"""

    modified_prompt = f"""{perspective_option.capitalize()} perspective 
           and {length_option.lower()} text and {voice_type.lower()} voice: {prompt}"""

    lm_output = get_lmstudio_output(modified_prompt, port)

    filename = "lmstudio_output.txt"
    write_to_desktop(filename, lm_output)

    desktop = XSCRIPTCONTEXT.getDesktop() # type: ignore  # noqa: F821
    model = desktop.getCurrentComponent()

    if not hasattr(model, "Text"):
        model = desktop.loadComponentFromURL("private:factory/swriter", "_blank", 0, ())

    text = model.Text
    tRange = text.End
    tRange.String = lm_output

    return None


def create_input_dialog():
    ctx = uno.getComponentContext()
    smgr = ctx.getServiceManager()
    dialog_provider = smgr.createInstanceWithContext("com.sun.star.awt.DialogProvider", ctx)

    dialog = dialog_provider.createDialog("vnd.sun.star.script:Standard.MyDialog?language=Basic&location=application")

    # Fiction Studio integration (added 2026-12-25, additive): wire the
    # launcher button, and auto-start the web GUI when the dialog opens —
    # but only if its server isn't already running, so repeated dialog opens
    # don't stack windows. Older dialogs without the button keep working.
    try:
        dialog.getControl("PB_FictionStudio").addActionListener(_FictionStudioListener())
    except Exception:
        pass
    if not _fiction_studio_running():
        try:
            launch_fiction_studio()
        except Exception:
            pass

    prompt_list = [None, None, None, None, None]  # TextBox, DialogType, PersonPerspective, VoiceType, Port

    # Get the default port (from the PortTextBox)
    port_text_box = dialog.getControl("PortTextBox")
    user_port = port_text_box.getText()  # Get the default port or user-defined port from the dialog
    
    # Execute the dialog
    dialog.execute()

    print(f"User port: {user_port}")

    text_box = dialog.getControl("TextBox")
    prompt_list[0] = text_box.getText()  # Get text from the input field

    # Get selected dialog type
    if dialog.getControl("Expanded").getModel().State == 1:
        prompt_list[1] = "Expanded"
    elif dialog.getControl("Simple").getModel().State == 1:
        prompt_list[1] = "Simple"
    elif dialog.getControl("Concise").getModel().State == 1:
        prompt_list[1] = "Concise"

    # Get selected person perspective
    if dialog.getControl("First").getModel().State == 1:
        prompt_list[2] = "First"
    elif dialog.getControl("Third").getModel().State == 1:
        prompt_list[2] = "Third Person"

    # Get selected voice type
    if dialog.getControl("Active").getModel().State == 1:
        prompt_list[3] = "Active"
    elif dialog.getControl("Passive").getModel().State == 1:
        prompt_list[3] = "Passive"

    # Get the port number from the PortTextBox
    prompt_list[4] = port_text_box.getText()  # Store the port entered by the user

    dialog.endExecute()  # Close the dialog

    return prompt_list


def main(*args):
    """Main function to run the dialog and process the input"""
    result = create_input_dialog()  # Wait for input

    # Unpack all five elements from result
    prompt, length_option, perspective_option, voice_type, port = result

    if prompt and length_option and perspective_option and voice_type and port:  # If inputs are not empty, process them
        PythonApi(prompt, length_option, perspective_option, voice_type, port)


# Call the main process
main()