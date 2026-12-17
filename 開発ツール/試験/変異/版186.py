"""版186 屋外3分配を壊したときに、対応する試験が失敗するか調べる。"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

tests = Path(__file__).resolve().parents[1]
main = tests.parents[1]
files = [main/'index.html', main.parent/'antenna_genba/index.html', main.parent/'antenna_viewer/index.html']
cases = [
    (0, 'add(powerSp.id, 1,', 'add("sp_2cw", 1,', '主系統と電源部に1個ずつ計上'),
    (0, 'inputId:"ext_power_conn", editTitle:"電源部接続"', 'inputId:"outer_splitter", editTitle:"電源部接続"', '系統図で電源部接続を編集できる'),
    (0, 'if(powerSp.count === 3){', 'if(false){', '再読込した系統図'),
    (0, 'powerSp.count + "分配器使用"', '"2分配器使用"', '調書の表示'),
    (1, '["splitter_3","屋外3分配（SP3CW）"],', '', '現場入力・配線名・保存'),
]

def run(paths):
    return subprocess.run(['node', str(tests/'smoke_v186_power.js'), *map(str,paths)],
                          capture_output=True, encoding='utf-8', timeout=180)

def main_test():
    base = run(files)
    if base.returncode != 0:
        raise SystemExit(base.stdout+base.stderr)
    with TemporaryDirectory() as temp:
        for index, before, after, expected in cases:
            code = files[index].read_bytes()
            if code.count(before.encode()) != 1:
                raise SystemExit('変更箇所を特定できません '+before)
            modified = Path(temp)/'index.html'
            modified.write_bytes(code.replace(before.encode(),after.encode()))
            paths = files.copy()
            paths[index] = modified
            result = run(paths)
            if not result.returncode or expected not in result.stderr+result.stdout:
                raise SystemExit('想定した失敗を検出できません '+expected+'\n'+result.stdout+result.stderr)
            print('検出', expected, flush=True)

if __name__ == '__main__':
    main_test()
