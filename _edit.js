const fs=require('fs');
function sub(f,a,b){let t=fs.readFileSync(f,'utf8');const crlf=t.includes('\r\n');if(crlf){a=a.replace(/\n/g,'\r\n');b=b.replace(/\n/g,'\r\n');}if(!t.includes(a))throw new Error(f+': '+a);fs.writeFileSync(f,t.replace(a,()=>b));}
const c='js/tour-chapter-2.js';
const line=(key,text)=>{let t=fs.readFileSync(c,'utf8');const re=new RegExp(`\\['${key}','(?:[^'\\\\]|\\\\.)*'`);if(!re.test(t))throw new Error(key);fs.writeFileSync(c,t.replace(re,()=>`['${key}','${text}'`));};
const step=(old,title,text)=>{let t=fs.readFileSync(c,'utf8');const re=new RegExp(`\\['${old}','(?:[^'\\\\]|\\\\.)*'`);if(!re.test(t))throw new Error(old);fs.writeFileSync(c,t.replace(re,()=>`['${title}','${text}'`));};
line('tests','Tests: {pause} stores continuity tests you have completed, and which passed, failed or need repeating.');
line('power','Verified Ground and Power: {pause} stores verified ground and power supply points that can be used for testing. This is pre-populated with a selection for each board, but you can add your own during testing.');
line('repairs','Faults and repairs: {pause} logs faults and issues, and what you have done to fix them.');
line('parts','Components: {pause} logs the condition of components for future work and tracks the continuity testing of every pin on selected ICs.');
line('notes','Notes: {pause} allows you to record anything else worth remembering about this Amiga board.');
line('history','History: {pause} provides full history of what you did and when.');
step('What a project is for','What are projects?','A project keeps your work on one Amiga in one place: completed tests, faults, repairs and notes. To start (or load) a Project, click the icon in the toolbar.');
step('Name it and choose the board','Creating a new project','Click the New Project icon, give your project a name and choose your board. You cannot change the board once you have started a project, although you can rename it.');
step('Find your way round','Find your way round','The top bar shows which project is open. The Project tab contains everything in your project, your changes are saved as you go. Everything is saved locally in your browser and can be exported/re-imported.');
const w='js/walkthrough.js';
sub(w," const wait=ms=>new Promise(done=>setTimeout(done,ms));\n"," const wait=ms=>new Promise(done=>setTimeout(done,ms));\n // {pause} in the script is a breath for the voice (scripts/narrate-tour.py), not something to read.\n const shownText=text=>text.replace(/\\s*\\{pause(?: [\\d.]+)?\\}/g,'');\n");
sub(w,"title.textContent=step.title;words.textContent=step.words;","title.textContent=shownText(step.title);words.textContent=shownText(step.words);");
sub(w,"words.textContent=frame.words||step.words;","words.textContent=shownText(frame.words||step.words);");
const n='scripts/narrate-tour.py';
sub(n,"PAUSE = 0.8  # seconds between the heading and the caption\n","PAUSE = 0.8  # seconds between the heading and the caption\nBREATH = 0.4  # seconds for {pause} in the script; {pause 2} is two seconds\n");
sub(n,"    return kokoro.create(text, voice='bm_fable', speed=1.0, lang='en-gb')\n","""    pieces = re.split(r'\\{pause(?: ([\\d.]+))?\\}', text)
    spoken, rate = [], 24000
    # Every other piece is the length given with a pause, or None.
    for index, piece in enumerate(pieces):
        if index % 2:
            spoken.append(np.zeros(int(rate * float(piece or BREATH)), dtype=np.float32))
        elif piece.strip():
            samples, rate = kokoro.create(piece.strip(), voice='bm_fable', speed=1.0, lang='en-gb')
            spoken.append(samples)
    return np.concatenate(spoken), rate
""");
