# commentaire
resource "aws_vpc" "principal" { cidr_block = "10.0.0.0/16" }
resource "aws_subnet" "prive" {
  vpc_id = aws_vpc.principal.id
  tags = { Name = "Sous-réseau privé" }
}
resource "aws_instance" "web" {
  subnet_id = aws_subnet.prive.id
  user_data = "echo ${aws_db_instance.base.address} aws_vpc.faux"
  vpc_security_group_ids = [aws_security_group.web.id]
}
resource "aws_security_group" "web" { vpc_id = aws_vpc.principal.id }
resource "aws_db_instance" "base" { password = "NE-PAS-REPRENDRE" }
module "journal" { source = "./journal"
  cible = aws_instance.web.id }
resource "aws_iam_role" "seul" {}
