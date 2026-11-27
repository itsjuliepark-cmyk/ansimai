# Synthetic payer-to-vendor feeds for 30 fictional members (Pacific Hanbit Health Plan, fictional).
import csv, os
M = [
# id, last, first, dob, sex, zip, lang_spoken, lang_written, race_self, cms_race, product, eff, dual, phone
('H5521-0004417','KIM','SOONJA','1958-04-12','F','90010','KOR','KOR','Asian: Korean','4','MAPD HMO','2024-01-01','N','mobile'),
('EMP-88231-02','LEE','JUNGHO','1966-09-03','M','07024','KOR','ENG','','','Employer PPO','2019-01-01','N','mobile'),
('H5521-0019830','NGUYEN','VAN MINH','1960-11-20','M','92844','VIE','VIE','Asian: Vietnamese','4','MAPD HMO','2018-01-01','N','mobile'),
('H5521-0007731','PARK','YOUNGSOOK','1955-07-02','F','90020','KOR','KOR','','4','MAPD HMO','2021-01-01','Y','landline'),
('H5521-0011208','CHOI','SANGCHUL','1952-03-18','M','90006','KOR','KOR','Asian: Korean','4','MAPD HMO','2016-01-01','N','mobile'),
('EMP-90412-01','KIM','JASON','1985-10-09','M','92618','ENG','ENG','','','Employer PPO','2021-03-01','N','mobile'),
('EMP-90377-01','LEE','JENNIFER','1979-05-22','F','90503','ENG','ENG','','','Employer PPO','2020-01-01','N','mobile'),
('H5521-0020114','CHEN','MEILING','1972-02-14','F','11354','CHI','CHI','','4','MAPD HMO','2023-01-01','N','mobile'),
('H5521-0013377','WANG','JIANGUO','1958-08-30','M','91776','CHI','CHI','Asian: Chinese','4','MAPD HMO','2019-01-01','N','mobile'),
('H5521-0016620','LIN','SHU-FEN','1970-06-11','F','91776','CHI','CHI','Asian: Taiwanese','4','MAPD HMO','2022-01-01','N','mobile'),
('H5521-0018042','TRAN','THI LAN','1963-01-25','F','92683','VIE','VIE','','4','MAPD HMO','2020-01-01','Y','mobile'),
('H5521-0021955','PHAM','HUNG','1955-12-03','M','95111','VIE','ENG','','4','MAPD HMO','2017-01-01','N','landline'),
('H5521-0009302','SANTOS','MARIA','1960-09-14','F','91950','TGL','ENG','Asian: Filipino','4','MAPD HMO','2021-01-01','N','mobile'),
('H5521-0012760','REYES','EDUARDO','1957-04-27','M','94015','TGL','ENG','','4','MAPD HMO','2018-01-01','N','mobile'),
('EMP-90888-03','GONZALEZ','MARIA','1983-03-08','F','92701','SPA','SPA','Hispanic: Mexican','','Employer PPO','2022-01-01','N','mobile'),
('H5521-0014481','HERNANDEZ','JUAN','1958-11-19','M','90022','SPA','SPA','','5','MAPD HMO','2016-01-01','Y','mobile'),
('EMP-91002-01','PATEL','RAJESH','1978-08-21','M','08820','ENG','ENG','','','Employer PPO','2020-01-01','N','mobile'),
('H5521-0022310','SHAH','SUNITA','1962-02-02','F','60645','GUJ','ENG','','4','MAPD HMO','2023-01-01','N','mobile'),
('H5521-0006044','TANAKA','YUMIKO','1955-01-30','F','90501','JPN','JPN','Asian: Japanese','4','MAPD HMO','2020-01-01','N','landline'),
('H5521-0003310','SMITH','ROBERT','1956-06-06','M','02139','ENG','ENG','White','1','MAPD HMO','2021-01-01','N','mobile'),
('H5521-0003871','JOHNSON','LINDA','1960-10-10','F','90505','ENG','ENG','White','1','MAPD HMO','2022-01-01','N','mobile'),
('H5521-0015529','GARCIA','ROBERTO','1964-07-04','M','78201','ENG','ENG','','5','MAPD HMO','2024-01-01','N','mobile'),
('H5521-0002018','KIM','YOUNGHO','1949-12-01','M','10019','KOR','KOR','','4','MAPD HMO','2015-01-01','N','landline'),
('H5521-0017706','JUNG','OKJA','1951-05-15','F','07650','KOR','KOR','','4','MAPD HMO','2019-01-01','Y','mobile'),
('H5521-0019211','HUYNH','MAI','1975-09-09','F','77072','VIE','VIE','','4','MAPD HMO','2025-01-01','Y','mobile'),
('EMP-91340-02','LIU','WEI','1990-04-04','M','94117','ENG','ENG','','','Employer PPO','2023-07-01','N','mobile'),
('H5521-0001127','BROWN','DAVID','1953-03-03','M','98103','ENG','ENG','White','1','MAPD HMO','2019-01-01','N','mobile'),
('H5521-0010505','CRUZ','ROSARIO','1959-12-12','F','96797','TGL','ENG','','4','MAPD HMO','2020-01-01','N','mobile'),
('EMP-90655-01','SINGH','ANIL','1970-01-20','M','95209','PAN','ENG','','','Employer PPO','2018-01-01','N','mobile'),
('H5521-0005588','YAMAMOTO','HIROSHI','1950-08-15','M','98104','ENG','ENG','','4','MAPD HMO','2017-01-01','N','landline'),
]
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'input/')+'eligibility.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['member_id','last_name','first_name','dob','sex','zip','lang_spoken','lang_written','race_ethnicity_self','cms_race_cd','product','eff_dt','dual_eligible','phone_type'])
    for r in M: w.writerow(r)
# medical claims: (member, claim_id, svc_dt, code, dx list, pos, specialty)
MED=[]
def c(m,cid,dt,code,dx,pos,spec): MED.append((m,cid,dt,code,'|'.join(dx),pos,spec))
K='H5521-0004417'; c(K,'M24-118201','2024-02-06','G0438',['Z00.00','Z68.24'],'11','Family medicine'); c(K,'M24-118201','2024-02-06','83036',['R73.03'],'81','Clinical lab'); c(K,'M25-020933','2025-02-11','G0439',['Z00.00','R73.03','E78.5','Z68.24'],'11','Family medicine'); c(K,'M25-031207','2025-03-12','77067',['Z12.31'],'22','Radiology')
L='EMP-88231-02'; c(L,'C22-551870','2022-12-02','76705',['B18.1'],'22','Radiology'); c(L,'C23-271144','2023-06-14','87517',['B18.1'],'81','Clinical lab'); c(L,'C24-640022','2024-09-17','99396',['Z00.00','F17.210','Z68.25'],'11','Internal medicine'); c(L,'C25-519930','2025-09-23','83036',['Z13.1'],'81','Clinical lab')
N='H5521-0019830'; c(N,'M19-338120','2019-05-10','45385',['Z12.11','D12.5'],'24','Gastroenterology'); c(N,'M19-338120','2019-05-10','88305',['D12.5'],'81','Pathology'); c(N,'M25-140377','2025-04-08','G0439',['Z00.00','R73.03','Z87.891','Z80.0'],'11','Family medicine')
c('H5521-0007731','M25-077310','2025-06-03','G0439',['Z00.00','Z68.23'],'11','Internal medicine'); c('H5521-0007731','M25-077310','2025-06-03','83036',['Z13.1'],'81','Clinical lab')
S='H5521-0011208'; c(S,'M21-112080','2021-04-20','76700',['B18.1'],'22','Radiology'); c(S,'M21-112080','2021-04-20','87517',['B18.1'],'81','Clinical lab'); c(S,'M22-112081','2022-05-11','76700',['B18.1'],'22','Radiology'); c(S,'M25-112082','2025-10-02','G0439',['Z00.00','B18.1','I10'],'11','Internal medicine')
c('EMP-90412-01','C25-904120','2025-01-15','99395',['Z00.00'],'11','Family medicine')
c('EMP-90377-01','C24-903770','2024-11-02','99396',['Z00.00'],'11','OB/GYN'); c('EMP-90377-01','C24-903770','2024-11-02','88175',['Z12.4'],'81','Pathology'); c('EMP-90377-01','C25-903771','2025-12-01','77067',['Z12.31'],'22','Radiology')
c('H5521-0020114','M24-201140','2024-03-08','G0438',['Z00.00','Z68.22'],'11','Family medicine'); c('H5521-0020114','M24-201141','2024-03-08','87340',['Z11.59'],'81','Clinical lab')
c('H5521-0013377','M24-133770','2024-08-19','G0439',['Z00.00','E11.9','Z68.26'],'11','Internal medicine'); c('H5521-0013377','M24-133770','2024-08-19','83036',['E11.9'],'81','Clinical lab')
c('H5521-0016620','M25-166200','2025-03-01','G0439',['Z00.00','Z80.0'],'11','Family medicine')
c('H5521-0018042','M25-180420','2025-02-20','G0439',['Z00.00','Z68.21'],'11','Family medicine')
c('H5521-0021955','M23-219550','2023-09-09','71271',['Z87.891','Z12.2'],'22','Radiology'); c('H5521-0021955','M25-219551','2025-09-12','G0439',['Z00.00','Z87.891'],'11','Internal medicine')
c('H5521-0009302','M25-093020','2025-05-05','G0439',['Z00.00','E11.9','I10'],'11','Family medicine'); c('H5521-0009302','M25-093020','2025-05-05','83036',['E11.9'],'81','Clinical lab')
c('H5521-0012760','M24-127600','2024-06-06','86480',['Z11.1'],'81','Clinical lab'); c('H5521-0012760','M24-127600','2024-06-06','G0439',['Z00.00','R76.11'],'11','Internal medicine')
c('EMP-90888-03','C25-908880','2025-07-07','99395',['Z00.00','Z68.29'],'11','Family medicine')
c('H5521-0014481','M25-144810','2025-01-22','G0439',['Z00.00','E11.65'],'11','Family medicine'); c('H5521-0014481','M25-144810','2025-01-22','83036',['E11.65'],'81','Clinical lab')
c('EMP-91002-01','C25-910020','2025-02-02','99396',['Z00.00','Z68.24','Z82.49'],'11','Internal medicine')
c('H5521-0022310','M24-223100','2024-04-04','G0438',['Z00.00','R73.03','Z68.23'],'11','Family medicine')
c('H5521-0006044','M22-060440','2022-10-10','45378',['Z12.11'],'24','Gastroenterology'); c('H5521-0006044','M25-060441','2025-10-01','G0439',['Z00.00','M81.0'],'11','Family medicine')
c('H5521-0003310','M24-033100','2024-02-02','45378',['Z12.11'],'24','Gastroenterology'); c('H5521-0003310','M25-033101','2025-02-03','G0439',['Z00.00','I10'],'11','Family medicine')
c('H5521-0003871','M25-038710','2025-04-14','77067',['Z12.31'],'22','Radiology'); c('H5521-0003871','M25-038711','2025-04-20','G0439',['Z00.00'],'11','Family medicine')
c('H5521-0015529','M24-155290','2024-12-12','G0438',['Z00.00','E78.5'],'11','Family medicine')
c('H5521-0002018','M20-020180','2020-07-07','43239',['K29.50'],'24','Gastroenterology'); c('H5521-0002018','M20-020180','2020-07-07','88305',['K31.A19'],'81','Pathology'); c('H5521-0002018','M25-020181','2025-08-08','G0439',['Z00.00'],'11','Internal medicine')
c('H5521-0017706','M25-177060','2025-03-30','G0439',['Z00.00','Z68.27'],'11','Family medicine')
c('H5521-0019211','M25-192110','2025-03-03','99204',['Z00.00'],'11','Family medicine')
c('EMP-91340-02','C24-913400','2024-12-20','99395',['Z00.00'],'11','Family medicine')
c('H5521-0001127','M23-011270','2023-03-03','45378',['Z12.11'],'24','Gastroenterology'); c('H5521-0001127','M25-011271','2025-03-04','G0439',['Z00.00','F17.210'],'11','Family medicine'); c('H5521-0001127','M25-011272','2025-03-20','71271',['F17.210','Z12.2'],'22','Radiology')
c('H5521-0010505','M25-105050','2025-06-06','G0439',['Z00.00','R73.03'],'11','Internal medicine')
c('EMP-90655-01','C25-906550','2025-05-15','99396',['Z00.00','E78.5','Z68.27'],'11','Family medicine')
c('H5521-0005588','M21-055880','2021-09-09','45378',['Z12.11'],'24','Gastroenterology'); c('H5521-0005588','M25-055881','2025-09-10','G0439',['Z00.00','I10'],'11','Internal medicine')
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'input/')+'medical_claims.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['member_id','claim_id','svc_dt','cpt_hcpcs','icd10_dx','place_of_service','provider_specialty']); [w.writerow(r) for r in MED]
RX=[('H5521-0004417','2025-05-14','omeprazole 20 mg DR capsule',90),('H5521-0004417','2026-07-08','omeprazole 20 mg DR capsule',90),
('H5521-0013377','2026-09-01','metformin 500 mg tablet',90),('H5521-0009302','2026-08-15','metformin 1000 mg tablet',90),('H5521-0014481','2026-10-02','metformin 1000 mg tablet',90),
('H5521-0011208','2022-06-01','entecavir 0.5 mg tablet',90),('H5521-0002018','2025-09-01','pantoprazole 40 mg DR tablet',90),('H5521-0003310','2026-05-01','lisinopril 10 mg tablet',90)]
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'input/')+'pharmacy_claims.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['member_id','fill_dt','drug','days_supply']); [w.writerow(r) for r in RX]
LAB=[('H5521-0004417','2025-02-11','4548-4','Hemoglobin A1c',6.0,'%'),('H5521-0004417','2025-02-11','13457-7','LDL cholesterol (calc)',149,'mg/dL'),
('EMP-88231-02','2023-06-14','1742-6','ALT',41,'U/L'),('EMP-88231-02','2025-09-23','4548-4','Hemoglobin A1c',5.6,'%'),
('H5521-0019830','2025-04-08','4548-4','Hemoglobin A1c',6.2,'%'),('H5521-0007731','2025-06-03','4548-4','Hemoglobin A1c',5.9,'%'),
('H5521-0011208','2022-05-11','1742-6','ALT',58,'U/L'),('H5521-0020114','2024-03-08','5196-1','HBsAg',"Negative",''),
('H5521-0013377','2024-08-19','4548-4','Hemoglobin A1c',7.4,'%'),('H5521-0009302','2025-05-05','4548-4','Hemoglobin A1c',8.1,'%'),
('H5521-0014481','2025-01-22','4548-4','Hemoglobin A1c',9.0,'%'),('H5521-0022310','2024-04-04','4548-4','Hemoglobin A1c',6.1,'%'),
('H5521-0010505','2025-06-06','4548-4','Hemoglobin A1c',6.0,'%')]
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'input/')+'lab_results.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['member_id','collect_dt','loinc','test_name','value','unit']); [w.writerow(r) for r in LAB]
print(len(M),'members',len(MED),'claim lines',len(RX),'fills',len(LAB),'labs')

# HEDIS gap list the plan already produces (simplified MY2026 logic): only CRC, breast and diabetes glycemic status.
from datetime import date
asof = date(2026,11,24)
def age(dob): y,m,d = map(int,dob.split('-')); return asof.year-y-((asof.month,asof.day)<(m,d))
colo = {'45378','45380','45381','45384','45385','G0105','G0121'}
gaps=[]
for r in M:
    mid,dob,sex = r[0],r[3],r[4]; a=age(dob)
    rows=[x for x in MED if x[0]==mid]
    if 45<=a<=75:
        ok=[x for x in rows if x[3] in colo and x[2]>='2017-01-01']
        gaps.append((mid,'COL-E','closed' if ok else 'open', f'colonoscopy {ok[0][2]}' if ok else 'no colonoscopy/FIT in lookback'))
    if sex=='F' and 50<=a<=74:
        ok=[x for x in rows if x[3]=='77067' and x[2]>='2024-10-01']
        gaps.append((mid,'BCS-E','closed' if ok else 'open', f'mammogram {ok[0][2]}' if ok else 'no mammogram since 2024-10-01'))
    dm=[x for x in rows if any(d.startswith('E11') for d in x[4].split('|'))]
    if dm and a<=75:
        a1=[l for l in LAB if l[0]==mid and l[2]=='4548-4' and l[1]>='2026-01-01']
        gaps.append((mid,'GSD','open','no 2026 HbA1c on file' if not a1 else f'HbA1c {a1[-1][4]}'))
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'input/')+'care_gaps.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['member_id','hedis_measure','status','evidence']); [w.writerow(g) for g in gaps]
print(len(gaps),'gap rows')
