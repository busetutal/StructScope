const EXAMPLES = {
  'Üyelik arama': {src:`def kesisim(a, b):
    sonuc = []
    for x in a:
        if x in b:
            sonuc.append(x)
    return sonuc`,input:[[7,3,9,2],[3,2,8]]},
  'Kuyruk · yerel kopya': {src:`def kuyruk(data):
    data = list(data)
    toplam = 0
    while data:
        toplam += data.pop(0)
    return toplam`,input:[[4,8,15,16,23]]},
  'Sayım': {src:`def en_cok_tekrar(data):
    en_cok = 0
    for x in data:
        en_cok = max(en_cok, data.count(x))
    return en_cok`,input:[[3,1,3,2,1,3]]},
  'Tekrarsız sayım': {src:`def tekrarsiz(data):
    gorulen = []
    for x in data:
        if x not in gorulen:
            gorulen.append(x)
    return len(gorulen)`,input:[[7,3,7,2,3]]},
  'Davranış farkını yakala': {src:`def kuyruk(data):
    while data:
        data.pop(0)
    return None`,input:[[1,2,3]]}
};
