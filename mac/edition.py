"""Build a local, self-contained Apple silicon edition from a clean core app."""
import argparse, hashlib, json, os, shutil, subprocess, tempfile, zipfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('edition',choices=['standard','lite'])
parser.add_argument('weights',type=Path,help='Prepared Glimmer home or pinned Gemma GGUF file')
parser.add_argument('output',type=Path)
parser.add_argument('--core',type=Path,default=Path('dist/OpenExplora.app'))
parser.add_argument('--app-only', action='store_true', help='Stage the verified app for Developer ID signing without a development ZIP')
args=parser.parse_args()
os.umask(0o077)
out=args.output.resolve()
out.mkdir(exist_ok=True,parents=True)
run=subprocess.check_call
spec=json.loads(Path('learning/bases.json').read_text())
lite=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {liteSpec} from './engine/lite.mjs';console.log(JSON.stringify(liteSpec))"]))
def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda:stream.read(4*1024*1024),b''):
            h.update(chunk)
    return h.hexdigest()
def weight(source,target,expected):
    if source.is_symlink() or not source.is_file() or digest(source)!=expected:
        raise ValueError('Weight checksum mismatch for '+source.name)
    target.mkdir(parents=True,exist_ok=True)
    run(['cp','-c',source,target/source.name])
def sign(path):
    run(['codesign','--force','--sign','-',path])
    run(['codesign','--verify','--strict',path])
def ignore(folder,names):
    return [name for name in names if name in ('__pycache__','.DS_Store','site-packages','test','idlelib','ensurepip') or name.endswith(('.pyc','.pyo'))]
name='OpenExplora '+args.edition.title()
archive=out/(name.replace(' ','-')+'-arm64.zip')
run(['codesign','--verify','--deep','--strict',args.core])
with tempfile.TemporaryDirectory(dir=out) as stage:
    app=Path(stage)/(name+'.app')
    run(['cp','-cR',args.core,app])
    res=app/'Contents/Resources'
    if (res/'builtin').exists(): raise ValueError('Expected the unextended core app')
    (res/'edition.txt').write_text(args.edition)
    run(['plutil','-replace','CFBundleName','-string',name,app/'Contents/Info.plist'])
    if args.edition=='lite':
        if args.weights.name!=lite['file']:raise ValueError('Wrong Lite file')
        weight(args.weights,res/'builtin/lite',lite['sha256'])
    else:
        shutil.rmtree(res/'llama')
        home=res/'builtin/muse'
        env=home/'env'
        python=args.weights/'env/bin/python'
        base=Path(subprocess.check_output([python,'-I','-c','import sys;assert sys.version_info[:3]==(3,12,16);print(sys.base_prefix)'],text=True).strip())
        (env/'bin').mkdir(parents=True)
        shutil.copy2(base/'bin/python3.12',env/'bin/python')
        lib=Path('lib/python3.12')
        shutil.copytree(base/lib,env/lib,ignore=ignore)
        # uv installs interpreter-specific paths. Relocate them without embedding the builder's home.
        for config in (env/lib).glob('_sysconfigdata*.py'):
            content=config.read_text().replace(str(base),'__OPENEXPLORA_PYTHON__')
            config.write_text(content+'\nimport sys\nbuild_time_vars = {k: v.replace("__OPENEXPLORA_PYTHON__",sys.prefix) if isinstance(v,str) else v for k,v in build_time_vars.items()}\n')
        # Use a fresh target rather than repackaging a user's Python environment.
        uv=args.weights/'uv-aarch64-apple-darwin/uv'
        if digest(uv)!='3996850e6d85e60b0142b40af4bd984822d65f736b52209921c47312450685cb':raise ValueError('Unexpected uv')
        run([uv,'pip','install','--no-config','--python',python,'--target',env/lib/'site-packages','--require-hashes','--only-binary',':all:','--link-mode','copy','-r','learning/requirements.lock'])
        shutil.rmtree(env/lib/'site-packages/bin',ignore_errors=True)
        for path in env.rglob('*'):
            if path.is_symlink():raise ValueError('Unexpected external link')
            if path.is_file():
                with path.open('rb') as stream:
                    if stream.read(4) in (bytes.fromhex('cffaedfe'),bytes.fromhex('cafebabe')):sign(path)
        run([env/'bin/python','-I','-B','-c','import sys,httpx,muse_inference,mlx.core,PIL; assert all(s.startswith(sys.prefix) for s in sys.path)'])
        for file,expected in spec['files'].items():
            weight(args.weights/spec['revision']/file,home/spec['revision'],expected)
        if digest(args.weights/'usage.txt')!='d04f6dc1bba1bdef906c089b0e1b773dbdcc2189165f8ee776ba8f54081056af':raise ValueError('Check pinned policy text')
        shutil.copy2(args.weights/'usage.txt',home/'USAGE_POLICY.md')
    (res/'builtin/README.txt').write_text('Base model · Apache-2.0. See ../LICENSE and ../NOTICE.\n'+json.dumps(lite if args.edition=='lite' else spec,indent=2)+'\n')
    for file in app.rglob('*'):
        if file.is_file() and file.suffix not in ('.pte','.gguf') and os.fsencode(str(Path.home())+'/') in file.read_bytes():
            raise ValueError('Build path in '+file.name)
    sign(app)
    run(['codesign','--verify','--deep','--strict',app])
    if args.app_only:
        target=out/app.name
        if target.exists(): raise FileExistsError(target)
        app.rename(target)
        print(target)
        raise SystemExit(0)
    temp=Path(stage)/archive.name
    with zipfile.ZipFile(temp,'w',allowZip64=True) as z:
        for path in sorted(app.rglob('*')):
            key=str(path.relative_to(stage))
            if path.is_symlink():
                link=os.readlink(path)
                if os.path.isabs(link) or '..' in Path(link).parts:raise ValueError('Invalid library link')
                entry=zipfile.ZipInfo(key)
                entry.create_system=3
                entry.external_attr=0o120777 << 16
                z.writestr(entry,link)
            elif path.is_file():
                z.write(path,key,compress_type=zipfile.ZIP_STORED if path.stat().st_size>100000000 else zipfile.ZIP_DEFLATED,compresslevel=1)
    checksum=digest(temp)
    temp.replace(archive)
    archive.with_suffix('.zip.sha256').write_text(checksum+'  '+archive.name+'\n')
    print(archive,archive.stat().st_size,checksum)
